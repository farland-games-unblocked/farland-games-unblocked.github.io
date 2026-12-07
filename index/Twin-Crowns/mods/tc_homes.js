/* =========================================================================
 * TWIN CROWNS — THE MANY HOUSES (tc_homes.js)  v1.0.0
 * =========================================================================
 * The engine raises every house from one of three recipes, so a street of
 * them reads as clones. This layer gives each house a second drawing pass:
 *
 *   THE MODELS    a fifth of the plain cottages grow a storey under the roof
 *                 (TOWNHOUSE); some get a front-facing CROSS-GABLE breaking
 *                 the slope. Nothing is ever drawn outside the house's own
 *                 footprint, so the building grid and the player's layout
 *                 are never touched. What is drawn is fixed by the realm
 *                 seed and the house's own number, so a realm always looks
 *                 the same.
 *   THE PARTS     dormers with lit windows, a balcony (the overhung houses),
 *                 a shop awning and hanging sign, a weathervane, a rose arch
 *                 over the gate, a laundry line, stepping stones to the gate.
 *   THE YARDS     a bench, flower pots, a chopping block, beehives, a barrow,
 *                 a small woodpile inside the fence; outside it, where the
 *                 ground is truly free, a big woodpile, a vegetable patch with
 *                 a scarecrow, a well, a hay cart, a young tree, crates,
 *                 barrels, a dovecote.
 *   THE STANDING  a realm restored from a save has its houses already merged
 *                 by the engine, drawn before the new colours and parts
 *                 existed. Every one of them is handed back to the renderer's
 *                 own loop and raised again — a few per tick, never in one
 *                 frozen frame — so old and new houses look alike.
 *
 * HOW IT HOLDS TOGETHER: every part is measured out of the house's own
 * buffers first — the wall planes, the roof's slope line, the jetty's floor —
 * and then drawn to sit ON those surfaces, a finger proud where it must be
 * seen and never coplanar with an engine face, so nothing flickers, floats
 * or fights. The parts are merged into the house's own body, roof and base
 * buffers BEFORE the engine bakes it, so the batching, the window glow, the
 * construction growth and the smoke all keep working.
 *
 * HOUSE RULES: everything runs inside safe(); a failure leaves the house
 * exactly as the engine drew it. Reachable through window.__tcHomes.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcHomes) return;

  var VERSION = '1.1.0';
  var POLL_MS = 400;
  var RAISE_MS = 150;
  var S = {
    gp: null, br: null, sim: null, T: null, seed: 1,
    wrapped: false, bakeWrapped: false,
    dressed: 0, standing: 0, raised: 0, props: 0, failed: 0, defights: 0,
    models: {}, parts: {},
    queue: [], queued: {}, seen: null,
    slots: new Map(),        /* grid cell -> [{x, z, r, id}] circles kept clear of ground cover */
    on: true, propsOn: true,
  };

  function safe(fn, dflt) { try { return fn(); } catch (e) { return dflt; } }
  function log() { try { console.info('%c[tc_homes]', 'color:#b5875a', Array.prototype.join.call(arguments, ' ')); } catch (e) {} }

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
  function srgb2lin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  /* a sRGB hex as the linear triple the engine stores in its vertex buffers */
  function lin(hex) {
    return [srgb2lin(((hex >> 16) & 255) / 255), srgb2lin(((hex >> 8) & 255) / 255), srgb2lin((hex & 255) / 255)];
  }
  function sh(c, f) { return [c[0] * f, c[1] * f, c[2] * f]; }
  function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function lum3(c) { return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }

  /* ---- the palette: the engine's own colours, so the parts belong to the house ----
   * The window dark (0x2A2118) and the lantern amber (0xE89A4C) are the two colours the
   * engine's glow shader looks for: a window painted with the first lights up at dusk,
   * a lamp painted with the second burns day and night. */
  var C = {
    timber: lin(0x4A3620), timberTop: lin(0x5C4429),
    wood: lin(0x8A6A45), woodLight: lin(0xA9855A),
    stone: lin(0x8F9096), stoneTop: lin(0xaaaab1), stoneLow: lin(0x6D6165),
    iron: lin(0x3A3A42), ironTop: lin(0x4A4A52),
    glass: lin(0x2A2118), glassTop: lin(0x372C1E),
    fire: lin(0xE89A4C), fireTop: lin(0xF0A04C),
    /* a dark that does NOT light up: the glow wants red clearly above blue */
    hole: lin(0x1c1a19),
    straw: lin(0xC2A24E), strawTop: lin(0xD4B45A),
    bark: lin(0x6F5233), cut: lin(0xC9A876), plank: lin(0x7C5C3C),
    soil: lin(0x6B4F34), soilTop: lin(0x5A4029),
    leaf: lin(0x4F7A3A), leafDark: lin(0x3D6230), leafLight: lin(0x6F9A47),
    bloom: [lin(0xE8656E), lin(0xF0D264), lin(0xDF8EC9), lin(0xF2EEE2)],
    cloth: [lin(0xD9D2C0), lin(0xB9C9D6), lin(0xC98F8A)],
    terra: lin(0xA8623C), water: lin(0x3F6F8F), pumpkin: lin(0xD9782B),
    stripe: lin(0x8F3A34), canvas: lin(0xE9DFC8),
  };

  /* ---- frames: every part is drawn in its own little frame and placed by a rotation + a move ---- */
  function I3() { return [1, 0, 0, 0, 1, 0, 0, 0, 1]; }
  function rotY(r) { var c = Math.cos(r), s = Math.sin(r); return [c, 0, s, 0, 1, 0, -s, 0, c]; }
  function rotX(r) { var c = Math.cos(r), s = Math.sin(r); return [1, 0, 0, 0, c, -s, 0, s, c]; }
  function rotZ(r) { var c = Math.cos(r), s = Math.sin(r); return [c, -s, 0, s, c, 0, 0, 0, 1]; }
  function mul(a, b) {
    var o = new Array(9), i, j, k, v;
    for (i = 0; i < 3; i++) for (j = 0; j < 3; j++) {
      v = 0;
      for (k = 0; k < 3; k++) v += a[i * 3 + k] * b[k * 3 + j];
      o[i * 3 + j] = v;
    }
    return o;
  }
  var IDENTITY = { x: 0, y: 0, z: 0, m: I3() };
  function frame(x, y, z, m) { return { x: x || 0, y: y || 0, z: z || 0, m: m || I3() }; }
  /* a frame inside a frame */
  function sub(F, x, y, z, m) {
    var p = pt(F, x, y, z);
    return { x: p[0], y: p[1], z: p[2], m: m ? mul((F || IDENTITY).m, m) : (F ? F.m : I3()) };
  }
  function pt(F, x, y, z) {
    if (!F) return [x, y, z];
    var m = F.m;
    return [F.x + m[0] * x + m[1] * y + m[2] * z, F.y + m[3] * x + m[4] * y + m[5] * z, F.z + m[6] * x + m[7] * y + m[8] * z];
  }
  /* a direction through a frame's rotation */
  function dir(F, v) {
    if (!F) return v;
    var m = F.m;
    return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
  }

  /* ---- a buffer of triangles with a colour on every corner ---- */
  function B() { this.p = []; this.c = []; }
  B.prototype.tri = function (a, b, c, ca, cb, cc) {
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.c.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
  };  /* a flat polygon; its winding is fixed so the face looks the way `hint` points.
   * shade: one factor per corner (a darker foot, a lighter head). */
  B.prototype.poly = function (F, pts, hint, col, shade) {
    var n = pts.length, i, P = [];
    if (n < 3) return;
    for (i = 0; i < n; i++) P.push(pt(F, pts[i][0], pts[i][1], pts[i][2]));
    var nx = 0, ny = 0, nz = 0;
    for (i = 0; i < n; i++) {
      var a = P[i], b = P[(i + 1) % n];
      nx += (a[1] - b[1]) * (a[2] + b[2]); ny += (a[2] - b[2]) * (a[0] + b[0]); nz += (a[0] - b[0]) * (a[1] + b[1]);
    }
    if (nx * nx + ny * ny + nz * nz < 1e-12) return;            /* nothing to see */
    var h = dir(F, hint);
    var flip = (nx * h[0] + ny * h[1] + nz * h[2]) < 0;
    for (i = 1; i < n - 1; i++) {
      var a = flip ? i + 1 : i, c = flip ? i : i + 1;
      var s0 = shade ? shade[0] : 1, s1 = shade ? shade[a] : 1, s2 = shade ? shade[c] : 1;
      this.tri(P[0], P[a], P[c],
        [col[0] * s0, col[1] * s0, col[2] * s0], [col[0] * s1, col[1] * s1, col[2] * s1], [col[0] * s2, col[1] * s2, col[2] * s2]);
    }
  };
  /* an upright box in a frame; (x0, y0, z0) is its low corner. opt: top / bottom colours,
   * grad = how dark the foot of the side faces is. */
  B.prototype.box = function (F, x0, y0, z0, w, h, d, col, opt) {
    opt = opt || {};
    var x1 = x0 + w, y1 = y0 + h, z1 = z0 + d, g = opt.grad || 1;
    if (w <= 0 || h <= 0 || d <= 0) return;
    this.poly(F, [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], opt.top || col);
    this.poly(F, [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], [0, -1, 0], opt.bottom || col);
    this.poly(F, [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, 1], col, [g, g, 1, 1]);
    this.poly(F, [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], col, [g * .86, g * .86, .86, .86]);
    this.poly(F, [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0], col, [g * .9, g * .9, .9, .9]);
    this.poly(F, [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [-1, 0, 0], col, [g * .9, g * .9, .9, .9]);
  };
  /* a box given by its centre */
  B.prototype.cbox = function (F, cx, y0, cz, w, h, d, col, opt) {
    this.box(F, cx - w / 2, y0, cz - d / 2, w, h, d, col, opt);
  };
  /* rings of a solid of revolution, bottom to top: [[y, radius], ...] (a last radius of 0 closes it in a point).
   * A cylinder, a frustum, a cone, a pyramid and a low-poly shrub are all the same call. */
  B.prototype.lathe = function (F, cx, cz, rings, n, col, opt) {
    opt = opt || {};
    var a0 = opt.a0 || 0, salt = opt.salt || 0, jr = [], i, k, R = [];
    if (n < 3 || rings.length < 2) return;
    for (i = 0; i < n; i++) jr.push(opt.jitter ? 1 + (hash2(i, salt, 3) - .5) * opt.jitter : 1);
    for (k = 0; k < rings.length; k++) {
      var row = [];
      for (i = 0; i < n; i++) {
        var an = a0 + i * 2 * Math.PI / n, r = rings[k][1] * jr[i];
        row.push([cx + Math.cos(an) * r, rings[k][0], cz + Math.sin(an) * r]);
      }
      R.push(row);
    }
    for (k = 0; k < rings.length - 1; k++) {
      var y0 = rings[k][0], y1 = rings[k + 1][0], h = Math.max(1e-3, y1 - y0);
      var slope = (rings[k][1] - rings[k + 1][1]) / h;
      for (i = 0; i < n; i++) {
        var j = (i + 1) % n, am = a0 + (i + .5) * 2 * Math.PI / n, ox = Math.cos(am), oz = Math.sin(am);
        var s = 0.84 + 0.16 * Math.max(0, ox * 0.55 + oz * 0.835);
        if (rings[k + 1][1] > 1e-4) this.poly(F, [R[k][i], R[k][j], R[k + 1][j], R[k + 1][i]], [ox, slope, oz], col, [s * .93, s * .93, s, s]);
        else this.poly(F, [R[k][i], R[k][j], R[k + 1][i]], [ox, slope, oz], col, [s * .9, s * .9, 1]);
      }
    }
    var last = rings[rings.length - 1][1];
    if (last > 1e-4 && !opt.noTop) this.poly(F, R[R.length - 1], [0, 1, 0], opt.top || col);
    if (!opt.noBottom) this.poly(F, R[0], [0, -1, 0], opt.bottom || col);
  };
  /* the buffer as a geometry of the engine's own classes, ready to merge */
  B.prototype.geo = function (T) {
    var g = new T.Geo(), n = this.p.length / 3;
    g.setAttribute('position', new T.Attr(new T.arr(this.p), 3));
    g.setAttribute('color', new T.Attr(new T.arr(this.c), 3));
    g.setAttribute('uv', new T.Attr(new T.arr(n * 2), 2));
    g.computeVertexNormals();
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  };

  /* ---- small pieces of carpentry, drawn in plain house coordinates ---- */
  /* a beam from one point to another: posts, rails, rafters, spokes, handles */
  function beam(b, p0, p1, w, h, col, capCol) {
    var dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2], L = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (L < 1e-3) return;
    dx /= L; dy /= L; dz /= L;
    var ux = 0, uy = 1, uz = 0;
    if (Math.abs(dy) > 0.95) { ux = 1; uy = 0; }
    var sv = cross([dx, dy, dz], [ux, uy, uz]), sl = Math.sqrt(sv[0] * sv[0] + sv[1] * sv[1] + sv[2] * sv[2]) || 1;
    var sx = sv[0] / sl, sy = sv[1] / sl, sz = sv[2] / sl;
    var tv = cross([sx, sy, sz], [dx, dy, dz]);
    var tx = tv[0], ty = tv[1], tz = tv[2], a = w / 2, c = h / 2;
    function P(p, s, t) { return [p[0] + sx * s + tx * t, p[1] + sy * s + ty * t, p[2] + sz * s + tz * t]; }
    var A = P(p0, a, c), Bq = P(p0, -a, c), Cq = P(p1, -a, c), D = P(p1, a, c), E = P(p0, a, -c), Fq = P(p0, -a, -c), G = P(p1, -a, -c), H = P(p1, a, -c);
    b.poly(null, [A, Bq, Cq, D], [tx, ty, tz], col);
    b.poly(null, [E, H, G, Fq], [-tx, -ty, -tz], sh(col, .8));
    b.poly(null, [A, D, H, E], [sx, sy, sz], sh(col, .9));
    b.poly(null, [Bq, Fq, G, Cq], [-sx, -sy, -sz], sh(col, .9));
    if (capCol) { b.poly(null, [D, Cq, G, H], [dx, dy, dz], capCol); b.poly(null, [A, E, Fq, Bq], [-dx, -dy, -dz], capCol); }
  }
  /* a flat slab given by its four top corners (a roof pitch, an awning) */
  function slab(b, F, top, thick, colTop, colBot) {
    var i, bot = [], cx = 0, cz = 0;
    for (i = 0; i < 4; i++) { cx += top[i][0] / 4; cz += top[i][2] / 4; bot.push([top[i][0], top[i][1] - thick, top[i][2]]); }
    b.poly(F, top, [0, 1, 0], colTop);
    b.poly(F, bot, [0, -1, 0], colBot);
    for (i = 0; i < 4; i++) {
      var j = (i + 1) % 4, mx = (top[i][0] + top[j][0]) / 2 - cx, mz = (top[i][2] + top[j][2]) / 2 - cz;
      b.poly(F, [top[i], top[j], bot[j], bot[i]], [mx, 0, mz], colBot);
    }
  }
  /* a tiled plane: o is a corner, u runs along the rows, v runs up the slope */
  function tiles(b, F, o, u, v, rows, cols, low, high, salt) {
    var n = cross(u, v), L = Math.sqrt(n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) || 1, i, j;
    n = [n[0] / L, n[1] / L, n[2] / L];
    if (n[1] < 0) n = [-n[0], -n[1], -n[2]];
    rows = Math.max(1, rows); cols = Math.max(1, cols);
    function P(a, c, off) {
      return [o[0] + u[0] * a + v[0] * c + n[0] * off, o[1] + u[1] * a + v[1] * c + n[1] * off, o[2] + u[2] * a + v[2] * c + n[2] * off];
    }
    for (i = 0; i < rows; i++) {
      var t0 = i / rows, t1 = Math.min(1, (i + 1) / rows + .045);
      var cl = mix3(low, high, t0), cu = mix3(low, high, t1), lc = lum3(cl), rt = lc > 1e-4 ? lum3(cu) / lc : 1;
      for (j = 0; j < cols; j++) {
        var f = .93 + .14 * hash2(j + salt, i * 31 + salt * 7, 5), s0 = j / cols, s1 = (j + 1) / cols;
        b.poly(F, [P(s0, t0, .03), P(s1, t0, .03), P(s1, t1, .034 + .004 * i), P(s0, t1, .034 + .004 * i)], n, sh(cl, f), [1, 1, rt, rt]);
      }
    }
  }
  /* a tiled gable roof over a wall box w × d, ridge along the frame's x, standing on the frame's y */
  function gable(b, F, w, d, h, ov, low, high, salt) {
    var hw = w / 2 + ov, hd = d / 2 + ov, side, i;
    var rows = Math.max(3, Math.round(h / .3)), cols = Math.max(3, Math.round(hw / .42)), nc = Math.max(2, Math.round(hw / .36));
    b.poly(F, [[-hw, 0, -hd], [hw, 0, -hd], [hw, 0, hd], [-hw, 0, hd]], [0, -1, 0], sh(low, .55));
    for (side = -1; side <= 1; side += 2) {
      tiles(b, F, [-hw, 0, side * hd], [2 * hw, 0, 0], [0, h, -side * hd], rows, cols, low, high, salt + (side > 0 ? 3 : 0));
      b.poly(F, [[-hw, -0.03, side * hd], [hw, -0.03, side * hd], [hw, .07, side * hd], [-hw, .07, side * hd]], [0, 0, side], sh(low, .72));
    }
    var cw = 2 * hw / nc;
    for (i = 0; i < nc; i++) b.box(F, -hw + i * cw - .01, h - .01, -.16, cw + .02, .15, .32, high, { top: sh(high, 1.08) });
  }
  /* the triangular wall under a gable end, with its bargeboards; x = the end's plane */
  function gableEnd(b, x, y, w, h, facing, col, timber) {
    b.poly(null, [[x, y, -w / 2], [x, y, w / 2], [x, y + h, 0]], [facing, 0, 0], col);
    if (timber) {
      beam(b, [x, y - .02, -w / 2 - .08], [x, y + h + .02, 0], .08, .1, C.timber, C.timberTop);
      beam(b, [x, y - .02, w / 2 + .08], [x, y + h + .02, 0], .08, .1, C.timber, C.timberTop);
    }
  }
  /* a window on a wall facing the frame's +z; zf = the face's z */
  function putWindow(b, F, cx, cy, zf, w, h, opt) {
    opt = opt || {};
    var x0 = cx - w / 2, y0 = cy - h / 2, fw = .085, s, i;
    b.box(F, x0, y0, zf - .03, w, h, .07, C.glass, { top: C.glassTop, bottom: C.hole });
    b.box(F, x0 - fw, y0 - fw, zf - .02, fw, h + 2 * fw, .13, C.timber, { top: C.timberTop });
    b.box(F, x0 + w, y0 - fw, zf - .02, fw, h + 2 * fw, .13, C.timber, { top: C.timberTop });
    b.box(F, x0, y0 + h, zf - .02, w, fw, .13, C.timber, { top: C.timberTop });
    b.box(F, x0, y0 - fw, zf - .02, w, fw, .13, C.timber, { top: C.timberTop });
    if (opt.mullion) b.box(F, cx - .025, y0, zf + .02, .05, h, .05, C.timber);
    if (opt.sill !== false) b.box(F, x0 - .1, y0 - fw - .06, zf - .02, w + .2, .06, .18, C.wood, { top: C.woodLight });
    if (opt.shutters) for (s = -1; s <= 1; s += 2) {
      b.box(F, cx + (s < 0 ? -(w / 2 + fw + .33) : w / 2 + fw + .03), y0 - .02, zf + .03, .3, h + .04, .05, C.wood, { top: C.woodLight, grad: .8 });
    }
    if (opt.flowerBox) {
      var by = y0 - fw - .19;
      b.box(F, x0 - .05, by, zf + .02, w + .1, .16, .2, C.wood, { top: C.woodLight });
      b.box(F, x0 - .02, by + .13, zf + .03, w + .04, .06, .15, C.leaf);
      for (i = 0; i < 4; i++) b.box(F, x0 - .03 + i * (w - .04) / 3 - .05, by + .17, zf + .07, .1, .09, .1, C.bloom[(i + (opt.salt || 0)) % C.bloom.length]);
    }
  }
  /* a plank door on a wall facing the frame's +z */
  function putDoor(b, F, cx, y0, zf, w, h, opt) {
    opt = opt || {};
    var x0 = cx - w / 2, fw = .09, i;
    b.box(F, x0, y0, zf - .02, w, h, .07, C.plank, { top: C.timberTop, grad: .82 });
    for (i = 1; i < 4; i++) b.box(F, x0 + w * i / 4 - .012, y0, zf + .05, .024, h, .012, C.hole);
    b.box(F, x0 - fw, y0, zf - .02, fw, h + fw, .14, C.timber, { top: C.timberTop });
    b.box(F, x0 + w, y0, zf - .02, fw, h + fw, .14, C.timber, { top: C.timberTop });
    b.box(F, x0, y0 + h, zf - .02, w, fw, .14, C.timber, { top: C.timberTop });
    b.box(F, x0 + w - .2, y0 + h * .48, zf + .05, .07, .07, .05, C.iron, { top: C.ironTop });
    if (opt.step !== false) b.box(F, x0 - .12, y0 - .09, zf - .02, w + .24, .09, .34, C.stone, { top: C.stoneTop });
  }
  /* a low shrub / a clump of leaves */
  function blob(b, F, x, y, z, r, col, salt) {
    b.lathe(F, x, z, [[y, r * .72], [y + r * .45, r], [y + r * 1.0, r * .62], [y + r * 1.3, 0]], 7, col, { salt: salt, jitter: .3, noBottom: true });
  }

  /* =========================================================================
   * THE HOUSE AS THE ENGINE DREW IT — measured, not assumed
   * ========================================================================= */
  /* Which recipe, how tall, which colours: read from the house's own buffers. */
  function measure(entry, b) {
    var pb = entry.body.geometry.attributes.position, cb = entry.body.geometry.attributes.color;
    var pr = entry.roof.geometry.attributes.position, nr = entry.roof.geometry.attributes.normal;
    var i, x, y, z, key, M = 0, zc = {}, xc = {}, bc = {};
    for (i = 0; i < pb.count; i++) {
      x = pb.getX(i); y = pb.getY(i); z = pb.getZ(i);
      if (y > M) M = y;
      key = Math.round(z * 20) / 20;
      if (z > 1.2) zc[key] = (zc[key] || 0) + 1;
      if (z < -1.2) bc[key] = (bc[key] || 0) + 1;
      key = Math.round(x * 20) / 20;
      if (x > 1.2) xc[key] = (xc[key] || 0) + 1;
    }
    function bigPlane(map, min) {
      var best = 0, bk = null, k;
      for (k in map) if (map[k] > best) { best = map[k]; bk = +k; }
      return best >= min ? bk : null;
    }
    var wallZ = bigPlane(zc, 200), wallX = bigPlane(xc, 150), backZ = bigPlane(bc, 60);
    if (wallZ == null) wallZ = 2.25;
    if (backZ == null) backZ = -2.3;
    if (wallX == null) wallX = 2.5;
    var tier = b.tier || 0, porch = wallX > 2.65;
    /* the jetty's overhung floor: a wide band of body verts just past the front wall */
    var jy = {}, jk, jbest = 0, jy0 = 0, jx0 = 1e9, jx1 = -1e9;
    for (i = 0; i < pb.count; i++) {
      y = pb.getY(i);
      if (pb.getZ(i) > wallZ + .18 && y > M - 2.2 && y < M - .4) {
        jk = Math.round(y * 10) / 10;
        jy[jk] = (jy[jk] || 0) + 1;
      }
    }
    for (jk in jy) if (jy[jk] > jbest) { jbest = jy[jk]; jy0 = +jk; }
    var jettyY = jbest >= 20 ? jy0 : 0;
    if (jettyY) {
      for (i = 0; i < pb.count; i++) if (pb.getZ(i) > wallZ + .18 && Math.abs(pb.getY(i) - jettyY) < .06) {
        x = pb.getX(i); if (x < jx0) jx0 = x; if (x > jx1) jx1 = x;
      }
      if (jx1 - jx0 < 3) jettyY = 0;                    /* narrow: a stair flight, not a jetty */
    }
    /* a jetty's upper front wall stands proud of the ground floor */
    var upZ = wallZ;
    if (jettyY) {
      var uc = {};
      for (i = 0; i < pb.count; i++) if (pb.getY(i) > jettyY + .3 && pb.getZ(i) > 1.5) {
        key = Math.round(pb.getZ(i) * 20) / 20; uc[key] = (uc[key] || 0) + 1;
      }
      upZ = bigPlane(uc, 100) || wallZ;
    }
    /* the jetty's upper windows: where the engine's own glass sits, so a balcony keeps clear */
    var jwx = [];
    if (jettyY) {
      for (i = 0; i < pb.count; i++) {
        y = pb.getY(i);
        if (y > jettyY + .3 && y < M - .25 && pb.getZ(i) > wallZ - .1
          && 0.2126 * cb.getX(i) + 0.7152 * cb.getY(i) + 0.0722 * cb.getZ(i) < .03) jwx.push(pb.getX(i));
      }
    }
    /* the roof: its eave, its ridge, and the slope line fitted over the front slope's
     * own tiles (their normals face up and forward — the chimney and the porch's
     * catslide never answer that description) */
    var eaveZ = 0, yc = {}, rgN = 0, rgY = 0;
    for (i = 0; i < pr.count; i++) {
      z = pr.getZ(i);
      if (z > eaveZ) eaveZ = z;
      if (Math.abs(z) < .3) { key = Math.round(pr.getY(i) * 20) / 20; yc[key] = (yc[key] || 0) + 1; }
    }
    for (key in yc) if (yc[key] > rgN) { rgN = yc[key]; rgY = +key; }
    var sn = 0, sz = 0, sy = 0, szz = 0, szy = 0, slope = null;
    if (!porch && nr) for (i = 0; i < pr.count; i++) {
      z = pr.getZ(i); y = pr.getY(i);
      if (z > .4 && z < eaveZ - .2 && y < M + 1.5 && nr.getZ(i) > .3 && nr.getY(i) > .3) {
        sn++; sz += z; sy += y; szz += z * z; szy += z * y;
      }
    }
    if (sn >= 8) {
      var det = sn * szz - sz * sz;
      if (Math.abs(det) > 1e-6) {
        var aa = (sy * szz - szy * sz) / det, bb = (sn * szy - sz * sy) / det;
        if (bb < -.3 && bb > -1.6 && aa > M) slope = function (zz) { return aa + bb * zz; };
      }
    }
    /* the wall coat: the commonest light colour of the body — THE FINE GRAIN's wash, if there was one */
    var bins = {}, best = null, bestN = 0, top = [0, 0, 0], topN = 0, bot = [0, 0, 0], botN = 0;
    for (i = 0; i < cb.count; i++) {
      var r = cb.getX(i), g = cb.getY(i), bl = cb.getZ(i), l = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      if (l < .4) continue;                                       /* timber, glass, doors and shutters are darker */
      key = ((r * 40) | 0) + ',' + ((g * 40) | 0) + ',' + ((bl * 40) | 0);
      bins[key] = (bins[key] || 0) + 1;
      if (bins[key] > bestN) { bestN = bins[key]; best = [r, g, bl]; }
      y = pb.getY(i);
      if (y > M - .3) { top[0] += r; top[1] += g; top[2] += bl; topN++; }
      else if (y < .45) { bot[0] += r; bot[1] += g; bot[2] += bl; botN++; }
    }
    var wall = best || lin(0xe7dcc2), wl = lum3(wall);
    var wallTop = topN ? [top[0] / topN, top[1] / topN, top[2] / topN] : sh(wall, 1.04);
    var wallLow = botN ? [bot[0] / botN, bot[1] / botN, bot[2] / botN] : sh(wall, .8);
    var grad = clamp(lum3(wallLow) / (wl || 1), .7, 1);
    /* the tile colours, from the back slope in two bands */
    var cr = entry.roof.geometry.attributes.color, mid = rgY ? (M + rgY) / 2 : M + 1.5;
    var lo = [0, 0, 0], loN = 0, hi = [0, 0, 0], hiN = 0;
    for (i = 0; i < pr.count; i++) {
      z = pr.getZ(i);
      if (z > -.7 || Math.abs(pr.getX(i)) > .7) continue;
      y = pr.getY(i);
      if (y > mid - .8 && y < mid - .2) { lo[0] += cr.getX(i); lo[1] += cr.getY(i); lo[2] += cr.getZ(i); loN++; }
      else if (y > mid + .2 && y < mid + .9) { hi[0] += cr.getX(i); hi[1] += cr.getY(i); hi[2] += cr.getZ(i); hiN++; }
    }
    return {
      tier: tier, M: M, wallZ: wallZ, backZ: backZ, wallX: wallX, porch: porch,
      jettyY: jettyY, upZ: upZ, jetWinX: jwx, eaveZ: eaveZ, ridge: rgY, slope: slope, rise: rgY ? rgY - M : 2,
      wall: wall, wallTop: wallTop, wallLow: wallLow, grad: grad,
      tileLow: loN ? [lo[0] / loN, lo[1] / loN, lo[2] / loN] : C.straw,
      tileHigh: hiN ? [hi[0] / hiN, hi[1] / hiN, hi[2] / hiN] : C.strawTop,
    };
  }

  /* ---- ground and neighbours ---- */
  var SCALE = .75;          /* the engine's houses are drawn at three quarters */
  function worldRect(b, x0, z0, x1, z1) {
    var th = (b.rot || 0) * Math.PI / 4, c = Math.cos(th), s = Math.sin(th), k = SCALE;
    var wx0 = b.x + k * (x0 * c + z0 * s), wx1 = b.x + k * (x1 * c + z0 * s), wx2 = b.x + k * (x1 * c + z1 * s), wx3 = b.x + k * (x0 * c + z1 * s);
    var wz0 = b.z + k * (-x0 * s + z0 * c), wz1 = b.z + k * (-x1 * s + z0 * c), wz2 = b.z + k * (-x1 * s + z1 * c), wz3 = b.z + k * (-x0 * s + z1 * c);
    return {
      x0: Math.min(wx0, wx1, wx2, wx3), x1: Math.max(wx0, wx1, wx2, wx3),
      z0: Math.min(wz0, wz1, wz2, wz3), z1: Math.max(wz0, wz1, wz2, wz3),
    };
  }
  /* the house's own body cells (centre rule of the engine's grid) */
  function ownGround(b) {
    var rects = safe(function () { return S.sim.buildingPlacementRects(b); }) || null, i;
    if (!rects) return null;
    for (i = 0; i < rects.length; i++) {
      var q = rects[i];
      if (q.kind === 'ground' && q.__tcHomes === undefined) return { x0: q.x0 - .5, z0: q.z0 - .5, x1: q.x1 + .5, z1: q.z1 + .5 };
    }
    return null;
  }
  /* no paved cell and no other work's body under this world rectangle */
  function groundClear(b, w, own) {
    var gr = S.sim.grid, cc, rr, cell, cx, cz;
    if (Math.abs(w.x0) > 274 || Math.abs(w.x1) > 274 || Math.abs(w.z0) > 274 || Math.abs(w.z1) > 274) return false;
    var c0 = Math.max(0, Math.floor((w.x0 + 280) / 4)), c1 = Math.min(139, Math.floor((w.x1 + 280) / 4));
    var r0 = Math.max(0, Math.floor((w.z0 + 280) / 4)), r1 = Math.min(139, Math.floor((w.z1 + 280) / 4));
    if (c1 < c0 || r1 < r0) return false;
    for (rr = r0; rr <= r1; rr++) for (cc = c0; cc <= c1; cc++) {
      cell = rr * 140 + cc; cx = -280 + 4 * cc + 2; cz = -280 + 4 * rr + 2;
      if (gr.island[cell] < 0 || gr.road[cell]) return false;
      if (gr.solid[cell] && !(own && cx > own.x0 && cx < own.x1 && cz > own.z0 && cz < own.z1)) return false;
    }
    return true;
  }
  /* is this rectangle of the house's own ground truly free for something new? */
  function isFree(b, rect, opt) {
    opt = opt || {};
    var sim = S.sim, w = worldRect(b, rect[0], rect[1], rect[2], rect[3]), i, k;
    if (!groundClear(b, w, ownGround(b))) return false;
    /* neighbours: any footprint rect of another work, eaves and gardens included.
     * THE NEAR GRID (the engine's own 160-unit cells) names the few that can matter. */
    var list = [], idx = safe(function () { return sim.__tcNeighborIndex(); }) || null, i, k;
    if (idx && idx.cells) {
      var gx = Math.floor(b.x / 160), gz = Math.floor(b.z / 160), ix, iz, arr;
      for (ix = gx - 1; ix <= gx + 1; ix++) for (iz = gz - 1; iz <= gz + 1; iz++) {
        arr = idx.cells.get(ix * 100000 + iz);
        if (!arr) continue;
        for (k = 0; k < arr.length; k++) if (arr[k].id !== b.id && Math.abs(arr[k].x - b.x) < 20 && Math.abs(arr[k].z - b.z) < 20) list.push(arr[k]);
      }
    } else {
      sim.buildings.forEach(function (e) { if (e.id !== b.id && Math.abs(e.x - b.x) < 20 && Math.abs(e.z - b.z) < 20) list.push(e); });
    }
    for (i = 0; i < list.length; i++) {
      var rects = safe(function () { return sim.buildingPlacementRects(list[i]); }) || null;
      if (!rects) continue;
      for (k = 0; k < rects.length; k++) {
        var q = rects[k];
        if (w.x0 - .1 < q.x1 && q.x0 - .1 < w.x1 && w.z0 - .1 < q.z1 && q.z0 - .1 < w.z1) return false;
      }
    }
    /* trees standing or reserved, and ore in the ground */
    var trees = sim.trees;
    if (trees) for (i = 0; i < trees.length; i++) {
      var t = trees[i];
      if (t.alive && t.x > w.x0 - .8 && t.x < w.x1 + .8 && t.z > w.z0 - .8 && t.z < w.z1 + .8) return false;
    }
    var dep = sim.world && sim.world.deposits;
    if (dep) for (i = 0; i < dep.length; i++) {
      var d = dep[i], dx = Math.max(w.x0 - d.position.x, 0, d.position.x - w.x1), dz = Math.max(w.z0 - d.position.z, 0, d.position.z - w.z1);
      if (Math.sqrt(dx * dx + dz * dz) < (d.radius || 3) + .6) return false;
    }
    /* level enough ground */
    var gs = opt.gs, lo = 1e9, hi = -1e9;
    if (gs) {
      var pts = [[rect[0], rect[1]], [rect[2], rect[1]], [rect[2], rect[3]], [rect[0], rect[3]], [(rect[0] + rect[2]) / 2, (rect[1] + rect[3]) / 2]];
      for (i = 0; i < 5; i++) {
        var g = gs(pts[i][0], pts[i][1]);
        if (!(g > -30 && g < 30)) return false;
        if (g < lo) lo = g;
        if (g > hi) hi = g;
      }
    }
    if (hi - lo > (opt.drop || 1.2)) return false;
    if (lo < -(opt.below || 1.4) || hi > (opt.above == null ? 1.2 : opt.above)) return false;
    return true;
  }
  function overlaps(a, q, m) { m = m || 0; return a[0] - m < q[2] && q[0] - m < a[2] && a[1] - m < q[3] && q[1] - m < a[3]; }
  /* how far a rectangle stands from a path (sampled) */
  function segDist(rect, p0, p1) {
    var i, best = 1e9;
    for (i = 0; i <= 8; i++) {
      var t = i / 8, x = p0[0] + (p1[0] - p0[0]) * t, z = p0[1] + (p1[1] - p0[1]) * t;
      var dx = Math.max(rect[0] - x, 0, x - rect[2]), dz = Math.max(rect[1] - z, 0, z - rect[3]);
      var d = Math.sqrt(dx * dx + dz * dz);
      if (d < best) best = d;
    }
    return best;
  }
  function shuffle(a, rnd) {
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  /* =========================================================================
   * THE PLAN — what this house gets, decided once by seed and house number
   * ========================================================================= */
  var PROP_SIZE = {       /* width × depth, in the house's own units */
    bench: [1.2, .44], pots: [.8, .36], block: [.5, .5], bees: [.74, .42], barrow: [1.0, .56], woodpile: [1.3, .74],
    crates: [.95, .72], barrels: [.78, .58], patch: [1.9, 2.3], well: [1.5, 1.3], cart: [1.75, 1.05], tree: [1.3, 1.3], dovecote: [.8, .8],
  };
  function planHouse(m, b, rnd, gs) {
    var p = { model: 'cottage', parts: [], props: [], used: [], id: b.id };
    var n = m.wallX * 2, h = m.porch ? -.6 : 0, stairs = !!(b.stairs && b.stairs.steps && b.stairs.steps.length);
    var i, k, q, roll = rnd();
    p.h = h;
    p.stairs = stairs;
    function take(chance) { return rnd() < chance; }

    /* --- the model: only shapes that keep the house's own footprint --- */
    var model = 'cottage';
    /* no 'townhouse' any more: lifting the engine's roof a storey and closing the gap with a band of
     * plaster read as a patch. A house grows taller only by the engine's own framed storeys. */
    if (!m.porch && m.slope && m.ridge - m.M > 1.5 && roll < .55) model = 'crossgable';
    p.model = model;
    if (model === 'crossgable') p.crossX = take(.5) ? -.95 : .95;

    /* --- the parts --- */
    if (model !== 'townhouse' && model !== 'crossgable' && m.slope && m.ridge - m.M > 1.5 && take(.42)) {
      p.parts.push('dormers');
      p.dormerX = take(.5) ? [-1.3, 1.3] : [take(.5) ? -1.25 : 1.25];
    }
    if (m.jettyY && m.tier <= 1 && take(.62)) {
      /* the balcony stands where the engine's own upper windows are not */
      var cand = [-2.2, -1.95, -1.6, -1.25, 0, 1.25, 1.6, 1.95, 2.2], pick = null, ci, wi, clash;
      for (ci = 0; ci < cand.length && pick == null; ci++) {
        clash = false;
        for (wi = 0; wi < m.jetWinX.length; wi++) if (Math.abs(cand[ci] - m.jetWinX[wi]) < .8) { clash = true; break; }
        if (!clash) pick = cand[ci];
      }
      if (pick != null) { p.parts.push('balcony'); p.balcX = pick; }
    }
    if (!m.porch && m.tier <= 1 && take(.24)) p.parts.push('awning');
    if (!m.porch && !m.jettyY && m.tier <= 1 && take(.34)) p.parts.push('sign');
    else if (!m.porch && !m.jettyY && m.tier <= 1 && take(.4)) p.parts.push('laundry');
    if (take(.27)) { p.parts.push('vane'); p.vaneX = take(.5) ? -.15 : (take(.5) ? 2.25 : -2.25); }
    if (!stairs) { p.parts.push('stones'); if (take(.42)) p.parts.push('arch'); }

    /* --- inside the fence: a narrow strip between the apron and the palings --- */
    var reserved = [[h - .98, 2.5, h + .98, 6.2], [n / 2 - .9, 2.95, n / 2 + .1, 3.8]];
    if (m.porch) reserved.push([2.0, 3.05, 2.6, 3.8], [-2.6, 3.05, -2.0, 3.8]);
    if (stairs) reserved.push([-3, 1.6, 3, 6.5]);                 /* a flight may run anywhere across the front */
    var strip = shuffle(['pots', 'block', 'bees', 'barrow', 'woodpile', 'pots', 'crates', 'barrels', 'bees', 'pots', 'bench'], rnd);
    if (m.porch) strip.unshift('bench');                 /* under the porch, out of the rain */
    var want = 2 + Math.floor(rnd() * 3), got = 0;
    for (i = 0; i < strip.length && got < want; i++) {
      var kind = strip[i], w = PROP_SIZE[kind][0], d = PROP_SIZE[kind][1], zc = 3.47, x, ok = false;
      var x0 = -2.78 + w / 2, x1 = 2.78 - w / 2, dir = take(.5) ? 1 : -1, steps = Math.max(0, Math.round((x1 - x0) / .12));
      if (x1 < x0) continue;
      for (k = 0; k <= steps && !ok; k++) {
        x = dir > 0 ? x0 + k * .12 : x1 - k * .12;
        var rect = [x - w / 2, zc - d / 2, x + w / 2, zc + d / 2], bad = false;
        for (q = 0; q < reserved.length && !bad; q++) if (overlaps(rect, reserved[q], .1)) bad = true;
        for (q = 0; q < p.used.length && !bad; q++) if (overlaps(rect, p.used[q], .12)) bad = true;
        if (bad) continue;
        if (!groundClear(b, worldRect(b, rect[0], rect[1], rect[2], rect[3]), ownGround(b))) continue;
        p.props.push({ kind: kind, x: x, z: zc, ry: take(.5) ? 0 : Math.PI, zone: 'yard', w: w, d: d });
        p.used.push(rect);
        ok = true; got++;
      }
    }

    /* --- outside the fence: only where the free-space test passes --- */
    var spots = [
      [-3.9, 4.95, 2.0, 1.6, 1], [3.9, 4.95, 2.0, 1.6, 1],
      [-4.5, .9, 1.7, 2.7, 0], [4.5, .9, 1.7, 2.7, 0],
      [-3.5, -4.3, 2.3, 1.7, 0], [3.5, -4.3, 2.3, 1.7, 0], [0, -4.5, 2.5, 1.6, 0],
      [-5.7, 2.7, 1.4, 1.6, 0], [5.7, 2.7, 1.4, 1.6, 0],
      [-2.15, 5.5, 1.3, 1.2, 1], [2.15, 5.5, 1.3, 1.2, 1],
    ];
    var big = shuffle(['woodpile', 'patch', 'well', 'cart', 'tree', 'crates', 'barrels', 'dovecote', 'crates', 'barrels', 'tree', 'woodpile'], rnd);
    var want2 = 1 + Math.floor(rnd() * 3), got2 = 0, rot = Math.floor(rnd() * spots.length), t;
    for (i = 0; i < big.length && got2 < want2; i++) {
      var kind2 = big[i], w2 = PROP_SIZE[kind2][0], d2 = PROP_SIZE[kind2][1];
      for (t = 0; t < spots.length; t++) {
        var sp = spots[(t + rot) % spots.length];
        if (w2 > sp[2] || d2 > sp[3]) continue;
        if (sp[4] && stairs) continue;
        var r2 = [sp[0] - w2 / 2, sp[1] - d2 / 2, sp[0] + w2 / 2, sp[1] + d2 / 2], bad2 = false;
        for (q = 0; q < p.used.length && !bad2; q++) if (overlaps(r2, p.used[q], .3)) bad2 = true;
        if (bad2) continue;
        if (segDist(r2, [h, 2.3], [h, 5.7]) < .45 || segDist(r2, [-2.67, 5.33], [h, 4.28]) < .4 || segDist(r2, [2.67, 5.33], [h, 4.28]) < .4) continue;
        if (!isFree(b, [r2[0] - .25, r2[1] - .25, r2[2] + .25, r2[3] + .25], { gs: gs, drop: 1.1 })) continue;
        p.props.push({ kind: kind2, x: sp[0], z: sp[1], ry: Math.floor(rnd() * 8) * Math.PI / 4, zone: 'free', w: w2, d: d2 });
        p.used.push([sp[0] - sp[2] / 2, sp[1] - sp[3] / 2, sp[0] + sp[2] / 2, sp[1] + sp[3] / 2]);
        got2++;
        break;
      }
    }
    return p;
  }

  /* =========================================================================
   * THE MODELS
   * ========================================================================= */
  var STOREY = .92;        /* the TOWNHOUSE's extra floor */
  /* TOWNHOUSE: the engine's whole roof is lifted by one floor, and the storey between
   * the old walls and it is closed with walls of the house's own coat — drawn a finger
   * proud of the engine's faces, so no two faces ever sit on the same plane. */
  function buildTownhouse(body, m, p, rnd) {
    var wx = m.wallX, wz = m.wallZ, bz = -Math.abs(m.backZ), y0 = m.M - .02, up = STOREY;
    /* The roof already includes both gable ends. The new storey meets its level sill on every side. */
    var yF = m.M + up, yB = yF, yS = yF;
    var s, cy = (y0 + Math.min(yF, yS)) / 2 + .1;
    body.poly(null, [[-wx, y0, wz + .03], [wx, y0, wz + .03], [wx, yF, wz + .03], [-wx, yF, wz + .03]], [0, 0, 1], m.wall, [m.grad, m.grad, 1, 1]);
    body.poly(null, [[-wx, y0, bz - .03], [wx, y0, bz - .03], [wx, yB, bz - .03], [-wx, yB, bz - .03]], [0, 0, -1], m.wall, [m.grad, m.grad, 1, 1]);
    for (s = -1; s <= 1; s += 2) {
      body.poly(null, [[s * (wx + .03), y0, bz], [s * (wx + .03), y0, wz], [s * (wx + .03), yS, wz], [s * (wx + .03), yS, bz]], [s, 0, 0], m.wall, [m.grad, m.grad, 1, 1]);
      /* the ring beam the lifted roof rests on, and the corner posts under it */
      body.box(null, s * (wx + .03) - (s > 0 ? .16 : 0), yS - .14, bz - .03, .16, .14, (wz - bz) + .06, C.timber, { top: C.timberTop });
      body.box(null, s * (wx + .03) - (s > 0 ? .15 : 0), y0, wz + .03 - .15, .15, yS - y0, .15, C.timber, { top: C.timberTop });
      body.box(null, s * (wx + .03) - (s > 0 ? .15 : 0), y0, bz - .03, .15, yS - y0, .15, C.timber, { top: C.timberTop });
    }
    var fb = rnd() < .6;
    putWindow(body, null, -1.3, cy, wz + .05, .55, .62, { shutters: true, flowerBox: fb, salt: 1 });
    putWindow(body, null, 1.3, cy, wz + .05, .55, .62, { shutters: true, flowerBox: !fb, salt: 2 });
    putWindow(body, frame(0, 0, bz - .05, rotY(Math.PI)), -1.3, cy, 0, .55, .62, {});
    putWindow(body, frame(wx + .05, 0, -.7, rotY(Math.PI / 2)), 0, cy, 0, .5, .58, { mullion: true });
    putWindow(body, frame(-wx - .05, 0, .5, rotY(-Math.PI / 2)), 0, cy, 0, .5, .58, { shutters: true });
  }
  /* a dormer or a cross-gable — one drawing: a box whose cheeks follow the measured
   * roof slope, a window in its face, and a small tiled roof of its own on top */
  function buildGableDormer(body, roof, m, xc, opt) {
    var w = opt.w, hw = w / 2, zf = opt.zf, zb = opt.zb, sY = m.slope, s, k;
    var yF = sY(zf), yB = sY(zb);
    var hgt = Math.min(opt.hgt, yB - yF + .1), yb = yF - .12, yt = yb + hgt;
    var rh = Math.min(opt.rh, m.ridge ? m.ridge - .12 - yt : opt.rh);
    if (hgt < .5 || rh < .18) return false;             /* it does not fit this roof: it is not drawn */
    for (s = -1; s <= 1; s += 2) {
      var xw = xc + s * hw;
      for (k = 0; k < 3; k++) {
        var z0 = zb + (zf - zb) * k / 3, z1 = zb + (zf - zb) * (k + 1) / 3;
        body.poly(null, [[xw, sY(z0) - .06, z0], [xw, sY(z1) - .06, z1], [xw, yt, z1], [xw, yt, z0]], [s, 0, 0], m.wall, [.84, .84, 1, 1]);
      }
    }
    body.poly(null, [[xc - hw, yb, zb], [xc + hw, yb, zb], [xc + hw, yt, zb], [xc - hw, yt, zb]], [0, 0, -1], sh(m.wall, .8));
    body.box(null, xc - hw, yb, zf - .08, w, hgt, .08, m.wall, { top: sh(m.wall, 1.05), grad: .86 });
    for (k = 0; k < opt.win; k++) {
      var wx = xc + (opt.win === 1 ? 0 : (k === 0 ? -w / 4.2 : w / 4.2));
      putWindow(body, null, wx, yb + hgt * .55, zf, opt.ww, opt.wh, { salt: k + (opt.salt || 0), mullion: opt.win > 1, shutters: opt.win === 1 && (k % 2 === 1) });
    }
    body.poly(null, [[xc - hw, yt - .01, zf], [xc + hw, yt - .01, zf], [xc, yt + rh, zf]], [0, 0, 1], m.wall);
    beam(roof, [xc - hw - .1, yt - .02, zf + .1], [xc, yt + rh + .02, zf + .1], .07, .09, C.timber, C.timberTop);
    beam(roof, [xc + hw + .1, yt - .02, zf + .1], [xc, yt + rh + .02, zf + .1], .07, .09, C.timber, C.timberTop);
    gable(roof, frame(xc, yt, (zb + zf) / 2, rotY(Math.PI / 2)), zf - zb + .1, w, rh, .1, m.tileLow, m.tileHigh, 41 + (opt.salt || 0));
    return true;
  }
  /* CROSS-GABLE: the same drawing, wide and tall, breaking the front slope */
  function buildCrossGable(body, roof, m, p, rnd) {
    return buildGableDormer(body, roof, m, p.crossX, {
      w: 2.2, zf: m.wallZ - .65, zb: m.wallZ - 1.75, hgt: .95, rh: .5, win: 2, ww: .56, wh: .6, salt: 9,
    });
  }

  /* =========================================================================
   * THE PARTS
   * ========================================================================= */
  /* a dormer on the front slope: the shared drawing, small */
  function buildDormer(body, roof, m, xc, salt) {
    return buildGableDormer(body, roof, m, xc, { w: .95, zf: m.wallZ - .45, zb: m.wallZ - 1.3, hgt: .78, rh: .4, win: 1, ww: .5, wh: .46, salt: salt });
  }
  /* a balcony on the jetty's own overhanging floor, with a windowed door behind it */
  function buildBalcony(body, m, p, rnd) {
    var xc = p.balcX, y = m.jettyY + .01, z0 = m.upZ + .02, z1 = m.upZ + .26, hw = .8, i;
    body.box(null, xc - hw, y, z0, hw * 2, .06, z1 - z0, C.wood, { top: C.woodLight });
    for (i = -1; i <= 1; i += 2) {
      body.box(null, xc + i * (hw - .07) - .04, y + .04, z1 - .09, .08, .62, .08, C.timber, { top: C.timberTop });
      body.box(null, xc + i * hw - .035, y + .3, z0, .06, .05, z1 - z0, C.wood);
    }
    body.box(null, xc - hw - .03, y + .64, z1 - .1, hw * 2 + .06, .07, .09, C.wood, { top: C.woodLight });
    body.box(null, xc - hw - .03, y + .33, z1 - .09, hw * 2 + .06, .05, .07, C.wood);
    putWindow(body, null, xc, y + .68, m.upZ + .02, .62, 1.04, { mullion: true, sill: false });
  }
  /* a striped awning over the front window */
  function buildAwning(body, m, p, rnd) {
    var mx = 1.45, x0 = mx - .8, x1 = mx + .8, zw = m.wallZ + .04, ze = m.wallZ + .64, yw = 2.02, ye = 1.86, k = 6, i, s;
    for (i = 0; i < k; i++) {
      var xa = x0 + (x1 - x0) * i / k, xb = x0 + (x1 - x0) * (i + 1) / k, col = i % 2 ? C.canvas : C.stripe;
      body.poly(null, [[xa, yw, zw], [xb, yw, zw], [xb, ye, ze], [xa, ye, ze]], [0, 1, .3], col);
      body.poly(null, [[xa, yw - .02, zw], [xb, yw - .02, zw], [xb, ye - .02, ze], [xa, ye - .02, ze]], [0, -1, -.3], sh(C.canvas, .62));
      body.poly(null, [[xa, ye - .02, ze], [xb, ye - .02, ze], [xb, ye + .09, ze + .015], [xa, ye + .09, ze + .015]], [0, .2, 1], col, [.86, .86, 1, 1]);
    }
    for (s = -1; s <= 1; s += 2) beam(body, [mx + s * .78, yw - .02, zw], [mx + s * .78, ye, ze], .05, .05, C.timber, C.timberTop);
  }
  /* a hanging sign on the blank stretch of wall left of the door */
  function buildSign(body, m, p, rnd) {
    var x = -1.6, y = 2.05, zw = m.wallZ + .04, ze = m.wallZ + .55, s;
    beam(body, [x, y, zw], [x, y, ze], .05, .05, C.iron, C.ironTop);
    beam(body, [x, y - .34, zw], [x, y - .03, ze - .14], .04, .04, C.iron);
    for (s = 0; s < 2; s++) body.box(null, x - .012, y - .23, zw + .25 + s * .22 - .012, .024, .23, .024, C.iron);
    body.box(null, x - .03, y - .64, zw + .12, .06, .41, .4, C.wood, { top: C.woodLight });
    body.box(null, x - .036, y - .58, zw + .19, .072, .28, .26, C.canvas, { grad: .92 });
    body.box(null, x - .042, y - .52, zw + .26, .084, .13, .12, C.stripe);
  }
  /* a line of washing under the eave, left of the door */
  function buildLaundry(body, m, p, rnd) {
    var z0 = m.wallZ + .02, z1 = m.wallZ + .4, x0 = -2.25, x1 = -1.05, y = 1.95, i;
    beam(body, [x0, y, z0], [x0, y, z1], .06, .06, C.timber, C.timberTop);
    beam(body, [x1, y, z0], [x1, y, z1], .06, .06, C.timber, C.timberTop);
    beam(body, [x0, y - .05, z1], [x1, y - .05, z1], .025, .025, C.iron);
    for (i = 0; i < 3; i++) {
      body.box(null, x0 + .14 + i * .38, y - .43 + rnd() * .08, z1 - .015, .3, .38, .022, C.cloth[i % C.cloth.length], { grad: .9 });
    }
  }
  /* a weathervane on the ridge, clear of the chimneys */
  function buildVane(roof, m, p, rnd) {
    var x = p.vaneX, y0 = m.ridge + .15 + (p.lift || 0), z = 0, i;
    roof.lathe(null, x, z, [[y0, .045], [y0 + 1.0, .03]], 6, C.iron, { noBottom: true });
    roof.lathe(null, x, z, [[y0 + .98, .07], [y0 + 1.1, 0]], 6, C.ironTop, { noBottom: true });
    beam(roof, [x - .3, y0 + .74, z], [x + .3, y0 + .74, z], .03, .03, C.iron);
    beam(roof, [x, y0 + .74, z - .3], [x, y0 + .74, z + .3], .03, .03, C.iron);
    /* the cockerel, cut from a sheet of iron */
    var P = [[-.3, 0], [-.4, .12], [-.3, .2], [-.2, .15], [-.06, .25], [.02, .34], [.1, .31], [.08, .25], [.17, .22], [.2, .08], [.1, 0]];
    var top = [], bot = [];
    for (i = 0; i < P.length; i++) { top.push([x + P[i][0], y0 + .84 + P[i][1], z + .012]); bot.push([x + P[i][0], y0 + .84 + P[i][1], z - .012]); }
    roof.poly(null, top, [0, 0, 1], C.ironTop);
    roof.poly(null, bot, [0, 0, -1], C.iron);
    for (i = 0; i < P.length; i++) beam(roof, top[i], top[(i + 1) % P.length], .024, .024, C.iron);
  }
  /* stepping stones from the gate to the lane */
  function buildStones(base, m, p, gs, rnd) {
    var h = p.h, i, x, z, r;
    for (i = 0; i < 6; i++) {
      x = h + (i % 2 ? .07 : -.07); z = 3.18 + i * .3; r = .24 + .05 * rnd();
      base.lathe(null, x, z, [[gs(x, z) - .05, r], [gs(x, z) + .05, r * .86]], 6, C.stone, { a0: rnd() * 6, top: C.stoneTop, salt: i, jitter: .18 });
    }
  }
  /* a rose arch over the gate */
  function buildArch(base, m, p, gs, rnd) {
    var h = p.h, z = 3.95, gw = .62, n = 7, i, last = null, gy = gs(h, z), k;
    for (i = 0; i <= n; i++) {
      var a = Math.PI * i / n, x = h - Math.cos(a) * gw, y = gy + 1.2 + Math.sin(a) * 1.02, cur = [x, y, z];
      if (last) beam(base, last, cur, .05, .05, C.timber, C.timberTop);
      last = cur;
      if (i > 0 && i < n && rnd() < .85) {
        var F = frame(x, y, z);
        base.lathe(F, .03, 0, [[-.12, .03], [.02, .17], [.14, .12], [.2, 0]], 5, rnd() < .5 ? C.leaf : C.leafDark, { salt: i, jitter: .4 });
        for (k = 0; k < 2; k++) base.box(F, -.07 + rnd() * .2, -.02 + rnd() * .16, -.09 + rnd() * .12, .07, .06, .07, C.bloom[(i + k) % C.bloom.length]);
      }
    }
  }

  /* =========================================================================
   * THE YARD — drawn at the frame's origin, on the ground
   * ========================================================================= */
  function drawProp(b, kind, F, rnd, m) {
    var i, k, s;
    switch (kind) {
      case 'bench':
        for (s = -1; s <= 1; s += 2) b.box(F, s * .5 - .04, -.06, -.17, .08, .43, .34, C.timber, { top: C.timberTop });
        b.box(F, -.6, .36, -.2, 1.2, .055, .4, C.wood, { top: C.woodLight });
        for (s = -1; s <= 1; s += 2) b.box(F, s * .5 - .04, .4, -.2, .08, .42, .05, C.timber, { top: C.timberTop });
        b.box(F, -.6, .56, -.195, 1.2, .24, .04, C.wood, { top: C.woodLight, grad: .86 });
        break;
      case 'pots':
        for (i = 0; i < 3; i++) {
          var px = (i - 1) * .27, r = .1 + .03 * (i % 2);
          b.lathe(F, px, 0, [[-.03, r * .76], [.17, r]], 8, C.terra, { top: sh(C.terra, .72) });
          b.lathe(F, px, 0, [[.16, r * .9], [.27, r * .5]], 6, C.leaf, { noBottom: true });
          for (k = 0; k < 3; k++) {
            var an = k * 2.1 + i;
            b.box(F, px + Math.cos(an) * r * .5 - .035, .25 + .03 * (k % 2), Math.sin(an) * r * .5 - .035, .07, .06, .07, C.bloom[(i + k) % C.bloom.length]);
          }
        }
        break;
      case 'block':
        b.lathe(F, 0, 0, [[-.05, .21], [.4, .2]], 8, C.bark, { top: C.cut, salt: 2, jitter: .08 });
        beam(b, pt(F, .03, .4, 0), pt(F, .22, .86, .06), .035, .035, C.wood, C.woodLight);
        b.box(F, -.08, .36, -.06, .18, .11, .1, C.iron, { top: C.ironTop });
        break;
      case 'bees':
        b.box(F, -.37, -.04, -.17, .74, .14, .34, C.wood, { top: C.woodLight });
        for (s = -1; s <= 1; s += 2) {
          var bx = s * .19;
          b.lathe(F, bx, 0, [[.1, .16], [.17, .19], [.29, .15], [.39, .07], [.44, 0]], 9, s > 0 ? C.straw : C.strawTop, { noBottom: true, salt: s, jitter: .1 });
          b.box(F, bx - .03, .12, .17, .06, .06, .05, C.hole);
        }
        break;
      case 'barrow':
        b.box(F, -.42, .3, -.24, .84, .2, .48, C.wood, { top: C.woodLight });
        b.box(F, -.36, .48, -.18, .72, .03, .36, C.hole);
        for (s = -1; s <= 1; s += 2) {
          beam(b, pt(F, s * .2, .32, -.2), pt(F, s * .16, .52, .8), .05, .05, C.wood, C.woodLight);
          b.lathe(sub(F, s * .29, .2, -.3, rotZ(Math.PI / 2)), 0, 0, [[0, .2], [.07, .2]], 10, C.timber, { top: C.wood, bottom: C.wood });
          b.box(F, s * .2 - .03, -.04, .42, .06, .36, .06, C.timber);
        }
        break;
      case 'woodpile':
        drawLogs(b, F, rnd() < .5 ? 5 : 4, .62, 0, 0);
        break;
      case 'crates':
        b.box(F, -.46, -.04, -.32, .44, .44, .44, C.wood, { top: C.woodLight, grad: .84 });
        b.box(F, .02, -.04, -.34, .42, .42, .42, C.wood, { top: C.woodLight, grad: .84 });
        b.box(F, -.2, .4, -.3, .4, .36, .4, C.wood, { top: C.woodLight, grad: .9 });
        b.box(F, -.48, .12, -.34, .92, .035, .02, C.timber);
        break;
      case 'barrels':
        for (s = -1; s <= 1; s += 2) {
          var cx = s * .2, cz = s > 0 ? .06 : -.06;
          b.lathe(F, cx, cz, [[-.04, .2], [.2, .235], [.4, .235], [.58, .2]], 9, C.plank, { top: C.woodLight, salt: s });
          b.lathe(F, cx, cz, [[.09, .243], [.13, .243]], 9, C.iron, { noBottom: true });
          b.lathe(F, cx, cz, [[.43, .243], [.47, .243]], 9, C.iron, { noBottom: true });
        }
        break;
      case 'patch':
        b.box(F, -.95, -.05, -1.15, 1.9, .13, 2.3, C.soil, { top: C.soilTop });
        for (i = 0; i < 3; i++) for (k = 0; k < 5; k++) {
          var gx = -.75 + k * .37, gz = -.9 + i * .5;
          b.lathe(F, gx, gz, [[.08, .04], [.16, .13], [.22, .07]], 6, k % 2 ? C.leaf : C.leafLight, { salt: i * 5 + k, jitter: .25 });
        }
        for (k = 0; k < 4; k++) b.lathe(F, -.72 + k * .48, .62, [[.08, .1], [.13, .15], [.23, .13], [.26, .06]], 7, C.pumpkin, { salt: k, jitter: .1 });
        for (k = 0; k < 4; k++) b.box(F, -.78 + k * .48 - .03, .24, .62 - .03, .06, .05, .06, C.leafDark);
        /* the scarecrow */
        beam(b, pt(F, 0, 0, -.05), pt(F, 0, 1.55, -.05), .06, .06, C.wood, C.woodLight);
        beam(b, pt(F, -.42, 1.12, -.05), pt(F, .42, 1.12, -.05), .05, .05, C.wood, C.woodLight);
        b.box(F, -.2, .66, -.09, .4, .5, .07, C.cloth[0], { grad: .86 });
        b.box(F, -.42, 1.05, -.085, .84, .09, .06, C.cloth[0]);
        b.lathe(F, 0, -.05, [[1.2, .1], [1.42, .1]], 6, C.strawTop, { top: C.cut });
        b.lathe(F, 0, -.05, [[1.42, .21], [1.45, .21]], 7, C.straw, { noBottom: false });
        b.lathe(F, 0, -.05, [[1.45, .13], [1.62, 0]], 7, C.straw, { noBottom: true });
        break;
      case 'well':
        b.lathe(F, 0, 0, [[-.05, .56], [.57, .52]], 10, C.stone, { top: C.stoneTop, salt: 3, jitter: .05 });
        b.lathe(F, 0, 0, [[.575, .37], [.585, .37]], 10, C.water, {});
        for (s = -1; s <= 1; s += 2) b.box(F, s * .5 - .05, .55, -.06, .1, 1.05, .12, C.wood, { top: C.woodLight });
        beam(b, pt(F, -.5, 1.35, 0), pt(F, .5, 1.35, 0), .09, .09, C.wood, C.woodLight);
        b.box(F, -.012, 1.0, -.012, .024, .36, .024, C.iron);
        b.lathe(F, 0, 0, [[.84, .1], [1.0, .11]], 8, C.wood, { top: C.woodLight });
        gable(b, sub(F, 0, 1.6, 0), 1.1, 1.0, .34, .17, m.tileLow, m.tileHigh, 17);
        break;
      case 'cart':
        for (s = -1; s <= 1; s += 2) {
          var Wf = sub(F, s * .5, .38, -.1, rotZ(Math.PI / 2));
          b.lathe(Wf, 0, 0, [[0, .38], [.09, .38]], 10, C.timber, { top: C.wood, bottom: C.wood });
          b.lathe(Wf, 0, 0, [[.09, .12], [.12, .12]], 8, C.woodLight, { noBottom: true });
        }
        beam(b, pt(F, -.5, .38, -.1), pt(F, .5, .38, -.1), .07, .07, C.timber);
        b.box(F, -.75, .5, -.45, 1.5, .1, .9, C.wood, { top: C.woodLight });
        b.box(F, -.75, .6, -.45, 1.5, .22, .06, C.wood);
        b.box(F, -.75, .6, .39, 1.5, .22, .06, C.wood);
        for (s = -1; s <= 1; s += 2) beam(b, pt(F, s * .45, .52, .42), pt(F, s * .5, .08, 1.25), .06, .06, C.wood, C.woodLight);
        b.lathe(F, 0, -.05, [[.6, .48], [.9, .38], [1.12, .18], [1.2, 0]], 7, C.straw, { noBottom: true, salt: 5, jitter: .2 });
        break;
      case 'tree':
        b.lathe(F, 0, 0, [[-.06, .1], [.7, .08], [1.2, .06]], 6, C.bark, { noTop: true });
        blob(b, F, 0, .92, 0, .6, C.leaf, 1);
        blob(b, F, .2, 1.28, .1, .48, C.leafLight, 2);
        blob(b, F, -.15, 1.58, -.05, .4, C.leafDark, 3);
        break;
      case 'dovecote':
        b.lathe(F, 0, 0, [[-.06, .09], [1.5, .07]], 6, C.timber, { noTop: true });
        b.box(F, -.3, 1.45, -.3, .6, .5, .6, C.wood, { top: C.woodLight });
        b.box(F, -.36, 1.92, -.36, .72, .05, .72, C.timber, { top: C.timberTop });
        for (s = 0; s < 2; s++) b.box(F, -.17 + s * .25, 1.66, .29, .09, .09, .04, C.hole);
        b.lathe(F, 0, 0, [[1.97, .46], [2.3, 0]], 4, m.tileLow, { a0: Math.PI / 4, noBottom: true });
        break;
      default:
        break;
    }
  }
  /* a stack of logs, laid along the frame's x; n in the bottom row, then fewer */
  function drawLogs(b, F, n, L, y0, z0) {
    var r = .085, rows = [n, n - 1, Math.max(0, n - 3)], k, row, cnt;
    for (row = 0; row < rows.length; row++) {
      cnt = rows[row];
      if (cnt <= 0) continue;
      for (k = 0; k < cnt; k++) {
        var z = z0 - (cnt - 1) * .09 + k * .18, y = y0 + r - .02 + row * .152;
        b.lathe(sub(F, L / 2, y, z, rotZ(Math.PI / 2)), 0, 0, [[0, r], [L, r]], 6, C.bark, { top: C.cut, bottom: C.cut, salt: row * 7 + k, jitter: .08 });
      }
    }
  }

  /* =========================================================================
   * PUTTING IT ON — merged into the engine's own buffers, before the bake
   * ========================================================================= */
  S.slotIds = new Map();     /* building id -> the cells its ground-cover slots sit in */

  function recoverThree(entry) {
    if (S.T) return S.T;
    var g = safe(function () { return entry.body.geometry; });
    if (!g || !g.attributes || !g.attributes.position) return null;
    S.T = { Geo: g.constructor, Attr: g.attributes.position.constructor, arr: g.attributes.position.array.constructor };
    return S.T;
  }
  /* append a drawn buffer to one of the house's own meshes. The engine merges
   * [base, body, roof] when it bakes, so whatever sits in those three buffers is
   * baked, batched, picked and lit exactly like the house itself. */
  function mergeInto(T, mesh, buf) {
    var g = mesh && mesh.geometry, names, bg, ng, i, src, add, out, n0, n1, sz, bb;
    if (!g || !buf || !buf.p.length || g.index || g.__tcShared || !g.attributes || !g.attributes.position) return false;
    if (g.attributes.position.array.constructor !== T.arr) return false;
    names = Object.keys(g.attributes);
    if (names.indexOf('color') < 0) return false;
    n0 = g.attributes.position.count; n1 = buf.p.length / 3;
    if (!(n1 > 0 && n1 < 200000)) return false;
    bg = buf.geo(T);
    for (i = 0; i < names.length; i++) {
      src = g.attributes[names[i]]; add = bg.attributes[names[i]];
      if (!add || !src || src.itemSize !== add.itemSize || src.array.constructor !== T.arr || src.count !== n0) { bg.dispose(); return false; }
    }
    ng = new T.Geo();
    for (i = 0; i < names.length; i++) {
      src = g.attributes[names[i]]; add = bg.attributes[names[i]]; sz = src.itemSize;
      out = new T.arr((n0 + n1) * sz);
      out.set(src.array, 0);
      out.set(add.array, n0 * sz);
      ng.setAttribute(names[i], new T.Attr(out, sz));
    }
    if (!g.boundingBox) g.computeBoundingBox();
    if (!g.boundingSphere) g.computeBoundingSphere();
    bb = g.boundingBox.clone();
    bb.union(bg.boundingBox);
    ng.boundingBox = bb;
    bg.dispose();
    mesh.geometry = ng;
    g.dispose();
    return true;
  }
  /* raise a mesh's whole drawing (the roof) by dy */
  function lift(mesh, dy) {
    var g = mesh && mesh.geometry, p = g && g.attributes && g.attributes.position, a, i;
    if (!p || !dy) return;
    a = p.array;
    for (i = 1; i < a.length; i += 3) a[i] += dy;
    p.needsUpdate = true;
    if (g.boundingBox) { g.boundingBox.min.y += dy; g.boundingBox.max.y += dy; }
    if (g.boundingSphere) g.boundingSphere.center.y += dy;
  }
  /* the chimney smoke follows a lifted roof */
  function moveSmoke(entry, dy) {
    var i, on = false;
    if (entry.smokeLocal) { for (i = 0; i < entry.smokeLocal.length; i++) entry.smokeLocal[i].m.y += dy; on = true; }
    else if (entry.smokeMounts) { for (i = 0; i < entry.smokeMounts.length; i++) entry.smokeMounts[i].y += dy * .75; on = true; }
    if (on && S.br) S.br.smokeDirty = true;
  }

  /* ---- no face of ours may share a plane with an engine face: two triangles on one plane
   * shimmer against each other (the "overlay" look). Every one of our triangles that lands
   * on an engine plane — measured exactly, not by eye — is pushed a hair along its own
   * outward normal, eight millimetres, where no eye can see it. ---- */
  function faceOf(A, o) {
    var ux = A[o + 3] - A[o], uy = A[o + 4] - A[o + 1], uz = A[o + 5] - A[o + 2];
    var vx = A[o + 6] - A[o], vy = A[o + 7] - A[o + 1], vz = A[o + 8] - A[o + 2];
    var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    var l = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (l < 1e-9) return null;
    return [nx / l, ny / l, nz / l, (nx * A[o] + ny * A[o + 1] + nz * A[o + 2]) / l];
  }
  function planeKey(f) {
    var s = f[0] < 0 || (f[0] === 0 && (f[1] < 0 || (f[1] === 0 && f[2] < 0))) ? -1 : 1;
    return Math.round(f[0] * s * 20) / 20 + ',' + Math.round(f[1] * s * 20) / 20 + ',' + Math.round(f[2] * s * 20) / 20
      + '|' + Math.round(f[3] * s * 40) / 40;
  }
  function defight(engAttrs, bufs) {
    var buckets = {}, moved = 0, o, j, k, f, list, bi, eA, buf;
    /* index every face of the engine's own three drawings by its plane */
    for (bi = 0; bi < engAttrs.length; bi++) {
      eA = engAttrs[bi] && engAttrs[bi].array;
      if (!eA) continue;
      for (o = 0; o + 9 <= eA.length; o += 9) {
        f = faceOf(eA, o);
        if (!f) continue;
        k = planeKey(f);
        if (!buckets[k]) buckets[k] = [];
        buckets[k].push(f);
      }
    }
    /* one pass: any triangle of ours that lands on an engine plane moves away at once */
    for (bi = 0; bi < bufs.length; bi++) {
      buf = bufs[bi];
      if (!buf || !buf.p.length) continue;
      for (o = 0; o + 9 <= buf.p.length; o += 9) {
        f = faceOf(buf.p, o);
        if (!f) continue;
        list = buckets[planeKey(f)];
        if (!list) continue;
        for (j = 0; j < list.length; j++) {
          var dot = f[0] * list[j][0] + f[1] * list[j][1] + f[2] * list[j][2];
          if (Math.abs(dot) < .9999) continue;
          if (Math.abs(f[3] - list[j][3] * (dot < 0 ? -1 : 1)) >= .0035) continue;
          var fE = list[j];
          var cx = (buf.p[o] + buf.p[o + 3] + buf.p[o + 6]) / 3, cy = (buf.p[o + 1] + buf.p[o + 4] + buf.p[o + 7]) / 3, cz = (buf.p[o + 2] + buf.p[o + 5] + buf.p[o + 8]) / 3;
          var m = (fE[0] * cx + fE[1] * cy + fE[2] * cz - fE[3] >= 0 ? 1 : -1) * .012;
          buf.p[o] += fE[0] * m; buf.p[o + 1] += fE[1] * m; buf.p[o + 2] += fE[2] * m;
          buf.p[o + 3] += fE[0] * m; buf.p[o + 4] += fE[1] * m; buf.p[o + 5] += fE[2] * m;
          buf.p[o + 6] += fE[0] * m; buf.p[o + 7] += fE[1] * m; buf.p[o + 8] += fE[2] * m;
          moved++;
          break;
        }
      }
    }
    return moved;
  }

  /* ---- ground-cover slots: circles THE LIVING COUNTRYSIDE keeps free of grass, flowers and stones ---- */
  function slotCells(x, z, r, fn) {
    var c0 = Math.max(0, Math.floor((x - r + 280) / 4)), c1 = Math.min(139, Math.floor((x + r + 280) / 4));
    var r0 = Math.max(0, Math.floor((z - r + 280) / 4)), r1 = Math.min(139, Math.floor((z + r + 280) / 4)), rr, cc;
    for (rr = r0; rr <= r1; rr++) for (cc = c0; cc <= c1; cc++) fn(rr * 140 + cc);
  }
  function addSlot(id, x, z, r) {
    var keys = S.slotIds.get(id);
    if (!keys) { keys = []; S.slotIds.set(id, keys); }
    slotCells(x, z, r, function (key) {
      var arr = S.slots.get(key);
      if (!arr) { arr = []; S.slots.set(key, arr); }
      arr.push({ x: x, z: z, r: r, id: id });
      keys.push(key);
    });
  }
  function forgetSlots(id) {
    var keys = S.slotIds.get(id), i, k, arr;
    if (!keys) return;
    S.slotIds.delete(id);
    for (i = 0; i < keys.length; i++) {
      arr = S.slots.get(keys[i]);
      if (!arr) continue;
      for (k = arr.length - 1; k >= 0; k--) if (arr[k].id === id) arr.splice(k, 1);
      if (!arr.length) S.slots.delete(keys[i]);
    }
  }
  /* a rectangle of ground covered with circles along its longer side */
  function slotRect(id, w, pad) {
    var hw = (w.x1 - w.x0) / 2, hz = (w.z1 - w.z0) / 2, cx = (w.x0 + w.x1) / 2, cz = (w.z0 + w.z1) / 2;
    var r = Math.min(hw, hz) + pad, n = Math.max(1, Math.ceil(Math.max(hw, hz) / r)), i, t;
    for (i = 0; i < n; i++) {
      t = n === 1 ? 0 : -1 + 2 * i / (n - 1);
      if (hw >= hz) addSlot(id, cx + t * (hw - r + pad), cz, r);
      else addSlot(id, cx, cz + t * (hz - r + pad), r);
    }
  }

  /* ---- THE DRESS: one house, drawn a second time ---- */
  function dress(entry, b) {
    var T = recoverThree(entry), rnd, m, p, gs, body, roof, base, up = 0, i, k, pr, F, w;
    if (!T || !S.br || typeof S.br.groundSampler !== 'function') return false;
    rnd = rngFrom(hashId(String(S.seed) + ':' + b.id));
    m = measure(entry, b);
    gs = S.br.groundSampler(b);
    p = planHouse(m, b, rnd, gs);
    if (!S.propsOn) p.props.length = 0;
    body = new B(); roof = new B(); base = new B();
    if (p.model === 'townhouse') { buildTownhouse(body, m, p, rnd); up = STOREY; p.lift = up; }
    else if (p.model === 'crossgable') buildCrossGable(body, roof, m, p, rnd);
    for (i = 0; i < p.parts.length; i++) {
      switch (p.parts[i]) {
        case 'dormers': for (k = 0; k < p.dormerX.length; k++) buildDormer(body, roof, m, p.dormerX[k], k); break;
        case 'balcony': buildBalcony(body, m, p, rnd); break;
        case 'awning': buildAwning(body, m, p, rnd); break;
        case 'sign': buildSign(body, m, p, rnd); break;
        case 'laundry': buildLaundry(body, m, p, rnd); break;
        case 'vane': buildVane(roof, m, p, rnd); break;
        case 'stones': buildStones(base, m, p, gs, rnd); break;
        case 'arch': buildArch(base, m, p, gs, rnd); break;
        default: break;
      }
    }
    for (i = 0; i < p.props.length; i++) {
      pr = p.props[i];
      drawProp(base, pr.kind, frame(pr.x, gs(pr.x, pr.z) - .02, pr.z, rotY(pr.ry)), rnd, m);
    }
    forgetSlots(b.id);
    S.defights += defight([
      entry.body.geometry.attributes.position,
      entry.roof.geometry.attributes.position,
      entry.base.geometry.attributes.position,
    ], [body, roof, base]);
    mergeInto(T, entry.body, body);
    mergeInto(T, entry.roof, roof);
    mergeInto(T, entry.base, base);
    if (up) { lift(entry.roof, up); moveSmoke(entry, up); }
    for (i = 0; i < p.props.length; i++) {
      pr = p.props[i];
      w = worldRect(b, pr.x, pr.z, pr.x, pr.z);
      addSlot(b.id, w.x0, w.z0, Math.max(pr.w, pr.d) / 2 * SCALE + .3);
    }
    entry.__tcHomes = { model: p.model, parts: p.parts.slice(), props: p.props.length, v: VERSION };
    S.dressed++;
    S.props += p.props.length;
    S.models[p.model] = (S.models[p.model] || 0) + 1;
    for (i = 0; i < p.parts.length; i++) S.parts[p.parts[i]] = (S.parts[p.parts[i]] || 0) + 1;
    return true;
  }
  function dressSafe(entry, b) {
    if (!entry || !b || b.type !== 'house' || entry.__tcHomes || !S.on) return false;
    if (!entry.base || !entry.body || !entry.roof || entry.base === entry.body || entry.baked) return false;
    try {
      if (dress(entry, b)) return true;
    } catch (err) {
      try { console.warn('[tc_homes] a house stays as the engine drew it:', err && err.message); } catch (e) {}
    }
    entry.__tcHomesFailed = true;
    S.failed++;
    return false;
  }

  /* ---- the renderer's own three doors ---- */
  function wrapRenderer() {
    var br = S.br, oc, ob, od;
    if (!br || typeof br.createEntry !== 'function' || typeof br.bakeEntry !== 'function' || typeof br.disposeEntry !== 'function') return;
    if (!br.createEntry.__tcHomes) {
      oc = br.createEntry.bind(br);
      br.createEntry = function (b) {
        var e = oc(b);
        /* at creation only when the wash is already on the walls; otherwise the bake does it */
        try { if (S.on && e && b && b.type === 'house' && e.body && e.body.geometry && e.body.geometry.__tcFlair) dressSafe(e, b); } catch (err) {}
        return e;
      };
      br.createEntry.__tcHomes = true;
    }
    if (!br.bakeEntry.__tcHomes) {
      ob = br.bakeEntry.bind(br);
      br.bakeEntry = function (e) {
        try { if (S.on && e && !e.__tcHomes) dressSafe(e, e.building); } catch (err) {}
        return ob(e);
      };
      br.bakeEntry.__tcHomes = true;
    }
    if (!br.disposeEntry.__tcHomes) {
      od = br.disposeEntry.bind(br);
      br.disposeEntry = function (e) {
        try { if (e && e.building) forgetSlots(e.building.id); } catch (err) {}
        return od(e);
      };
      br.disposeEntry.__tcHomes = true;
    }
    S.wrapped = true;
  }

  /* ---- THE STANDING: houses merged before this layer arrived go back up one by one ---- */
  function byId(a, b) {
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
  }
  function sweepStanding() {
    var br = S.br, list = [], n = 0;
    if (!br || !br.entries || !S.on) return 0;
    br.entries.forEach(function (e, id) {
      var b = e && e.building;
      if (!b || b.type !== 'house' || e.__tcHomes || e.__tcHomesFailed || S.queued[id]) return;
      if (!(e.baked || e.__tcBed)) return;                 /* still rising: the bake dresses it */
      S.queued[id] = 1;
      list.push(id);
    });
    if (!list.length) return 0;
    list.sort(byId);                                       /* the oldest first, as a live realm raises them */
    for (n = 0; n < list.length; n++) S.queue.push(list[n]);
    S.standing += list.length;
    return list.length;
  }
  function raiseSome(budgetMs, maxN) {
    var br = S.br, t0 = Date.now(), n = 0, id, e, b, fresh;
    if (!br || !br.entries) return 0;
    while (S.queue.length) {
      id = S.queue.shift();
      delete S.queued[id];
      e = br.entries.get(id);
      b = e && e.building;
      if (!e || !b || b.type !== 'house' || e.__tcHomes) continue;
      try {
        br.disposeEntry(e);
        br.entries.delete(id);
        fresh = br.createEntry(b);
        br.entries.set(id, fresh);
        if (fresh && b.state === 'complete') fresh.popT = 1;   /* the engine's own pop, as for a tier won */
        S.raised++;
      } catch (err) {
        S.failed++;
      }
      n++;
      if (Date.now() - t0 >= budgetMs || (maxN && n >= maxN)) break;
    }
    return n;
  }

  /* ---- follow the engine ---- */
  function reset() {
    S.queue.length = 0; S.queued = {};
    S.slots.clear(); S.slotIds.clear();
    S.br = null; S.sim = null; S.T = null; S.wrapped = false;
  }
  function ensure() {
    var gp = gameplay(), br, sim;
    if (!inWorld(gp) || !engine()) return;
    br = safe(function () { return gp.buildingRender; }) || null;
    sim = gp.sim;
    if (!br || !sim || !sim.grid) return;
    if (gp !== S.gp || br !== S.br) { reset(); S.gp = gp; S.br = br; }
    S.sim = sim;
    S.seed = safe(function () { return sim.world && sim.world.seed; }) || 1;
    wrapRenderer();
    sweepStanding();
    raiseSome(8);
  }
  function boot() { try { ensure(); } catch (err) { try { console.warn('[tc_homes] boot', err && err.message); } catch (e) {} } }
  if (typeof document !== 'undefined') {
    boot();
    setInterval(boot, POLL_MS);
    window.addEventListener('load', boot);
  }

  window.__tcHomes = {
    get version() { return VERSION; },
    get armed() { return S.wrapped; },
    stats: function () {
      var slots = 0, k;
      S.slots.forEach(function (a) { slots += a.length; });
      return {
        dressed: S.dressed, standing: S.standing, raised: S.raised, props: S.props, failed: S.failed, defights: S.defights,
        queued: S.queue.length, slots: slots,
        models: Object.keys(S.models).reduce(function (o, k) { o[k] = S.models[k]; return o; }, {}),
        parts: Object.keys(S.parts).reduce(function (o, k) { o[k] = S.parts[k]; return o; }, {}),
      };
    },
    /* the circles to keep clear of ground cover in one grid cell */
    slotsIn: function (cell) { return S.slots.get(cell) || null; },
    sweep: sweepStanding,
    raise: function (maxN) { return raiseSome(1e9, maxN || 0); },
    inspect: function (id) {
      var e = S.br && S.br.entries.get(id);
      return e && e.__tcHomes ? JSON.parse(JSON.stringify(e.__tcHomes)) : null;
    },
    setProps: function (on) { S.propsOn = !!on; },
    setOn: function (on) { S.on = !!on; },
    /* the dress itself, for the harness: one more drawing of one house */
    dress: function (entry, b) { return dressSafe(entry, b); },
    lastBad: function () { return S.lastBad || []; },
  };
  log('The Many Houses v' + VERSION + ' loaded');
})();
