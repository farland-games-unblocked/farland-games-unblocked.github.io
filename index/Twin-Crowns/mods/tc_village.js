/* =========================================================================
 * TWIN CROWNS — THE LIVING VILLAGE (tc_village.js)  v1.0.0
 * =========================================================================
 * The kingdom as a community, not a scatter of models. See
 * docs/VILLAGE-LIFE-PLAN.md for the design.
 *
 *   THE LINKS   neighbours connect: a timber bridge-room over the gap of two
 *               aligned cottages, garden walls with gates, shared back gardens
 *               with washing lines, hedges between backs, lantern strings and
 *               festival bunting across lanes, stepping stones door to door,
 *               and a village nook (shade tree, ring bench, lamp) where three
 *               or more houses gather.
 *   THE HOMES   every house gets a seeded mix of lived-in details against its
 *               real walls: flower beds, a door lantern, a bench, ivy, a log
 *               store, a rain barrel, a herb garden, a hen coop, beehives.
 *   THE WORK    every other structure shows its trade: the forge's anvil and
 *               glowing coals, the tavern's tables and barrels, the barracks'
 *               dummies and weapon racks, the church's graveyard, log piles,
 *               sacks, crates, nets, ore carts, banners and torches.
 *
 * HOW IT HOLDS TOGETHER: each building's real wall box, door side and eave are
 * read from its own entry; the 4-unit grid says where roads, other buildings,
 * water and the ground are. Nothing is placed on a road, over a door or stair,
 * inside another building, on water or on a steep slope, nor on a prop of
 * THE MANY HOUSES (tc_homes). Everything is low-poly geometry merged into a
 * few meshes per map area, drawn with the buildings' own material (same light,
 * shadows, finishes and night glow). It is rebuilt, throttled, whenever the
 * town changes. Seeded by building id: a realm always looks the same.
 *
 * HOUSE RULES: everything runs inside safe(); if anything fails the realm is
 * exactly as before. Console: __tcVillage.set({links|homes|work|on: false}).
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcVillage) return;

  var VERSION = '1.0.0';
  var POLL_MS = 600;
  var QUIET_MS = 450;
  var LS_KEY = 'tcVillage.v1';
  var CHUNK = 64;

  function safe(fn, dflt) { try { return fn(); } catch (e) { S.lastError = String(e && (e.stack || e.message) || e).slice(0, 500); return dflt; } }
  function log() { try { console.info('%c[tc_village]', 'color:#8fb46a', Array.prototype.join.call(arguments, ' ')); } catch (e) {} }

  var opts = (function () { try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch (e) { return {}; } })();
  var ON = { on: opts.on !== false, links: opts.links !== false, homes: opts.homes !== false, work: opts.work !== false };

  var S = {
    engine: null, sim: null, br: null, T: null, group: null, meshes: [],
    key: '', pendingKey: '', changedAt: 0, built: 0, lastError: null,
    stats: {},
  };

  /* ---------------------------------------------------------------------
   * small maths
   * ------------------------------------------------------------------- */
  function srgb2lin(c) { return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }
  function lin(hex) { return [srgb2lin(((hex >> 16) & 255) / 255), srgb2lin(((hex >> 8) & 255) / 255), srgb2lin((hex & 255) / 255)]; }
  function shade(c, f) { return [c[0] * f, c[1] * f, c[2] * f]; }
  function mix3(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function hashStr(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rngFrom(seed) {
    var a = seed | 0;
    return function () {
      a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pick(arr, r) { return arr[Math.floor(r() * arr.length) % arr.length]; }
  function angDiff(a, b) { var d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; }

  /* ---------------------------------------------------------------------
   * the palette (linear, like the engine's vertex buffers). The window dark
   * 0x2A2118 lights up at dusk and the lantern amber 0xE89A4C burns day and
   * night: both are what the building shader looks for.
   * ------------------------------------------------------------------- */
  var C = {
    timber: lin(0x4A3620), timberTop: lin(0x5C4429), wood: lin(0x8A6A45), woodLight: lin(0xA9855A),
    plank: lin(0x7C5C3C), bark: lin(0x6F5233), cut: lin(0xC9A876),
    stone: lin(0x8F9096), stoneTop: lin(0xAAAAB1), stoneDark: lin(0x6D6165), cobble: lin(0x9A938A),
    plaster: lin(0xE7DCC2), plasterTop: lin(0xF0E8D4),
    iron: lin(0x3A3A42), ironTop: lin(0x4A4A52),
    glass: [0.02315, 0.01521, 0.00913], fire: lin(0xE89A4C), fireTop: lin(0xF0A04C),
    soil: lin(0x6B4F34), soilDark: lin(0x5A4029), straw: lin(0xC2A24E), strawTop: lin(0xD4B45A),
    leaf: lin(0x4F7A3A), leafDark: lin(0x3D6230), leafLight: lin(0x6F9A47), hedge: lin(0x46703A),
    rope: lin(0x8C7A5A),
    tile: lin(0xC4683A), tileDark: lin(0xA6532D),
    bloom: [lin(0xE8656E), lin(0xF0D264), lin(0xDF8EC9), lin(0xF2EEE2), lin(0x9C7FD9), lin(0xD68A5C)],
    cloth: [lin(0xE9E2CF), lin(0xB9C9D6), lin(0xC98F8A), lin(0xD8C27A), lin(0x9FB58E), lin(0xC7A6C9)],
    flag: [lin(0xC23B33), lin(0xE3B23C), lin(0x2F6FAE), lin(0xF2EEE2), lin(0x3E8E55)],
    hen: lin(0xF1ECE0), henRed: lin(0xC8322A), hive: lin(0xD9B35A),
    bread: lin(0xC08A45), sack: lin(0xD8CBA6), sackDark: lin(0xBFAE86),
    target: [lin(0xF2EEE2), lin(0xC23B33)],
    grave: lin(0x9A9AA0), net: lin(0x6E6550), fish: lin(0xA9B4BA),
    ore: lin(0x5B5552), gold: lin(0xD9A93A),
    water: lin(0x3F6F8F),
  };
  var KINGDOM_COL = [lin(0xC23B33), lin(0x2F6FAE)];

  /* ---------------------------------------------------------------------
   * THE BUILDER: flat-shaded, vertex-coloured triangles in world space
   * ------------------------------------------------------------------- */
  function G() { this.p = []; this.n = []; this.c = []; this.tg = []; this.tag = 0; }   /* tag: the engine finish (3 = tilled earth) */
  /* THE CRAFT — what makes a prop look modelled for this world rather than placed on it, the
   * same three habits the engine's own models have:
   *   - no ruler edges: every corner is nudged a few millimetres (the same nudge wherever
   *     pieces share a corner, so nothing opens up);
   *   - no flat paint: each vertex carries a whisper of its own tone;
   *   - contact: the sides of a thing darken as they near the ground it stands on.
   * Applied while the village is laid (CRAFT.on); animals and carts are built clean. */
  var CRAFT = { on: false, h: new Map() };
  function craftGround(x, z) {
    var k = Math.round(x * 2) + ',' + Math.round(z * 2), v = CRAFT.h.get(k);
    if (v === undefined) { v = hAt(x, z); CRAFT.h.set(k, v); }
    return v;
  }
  function vh(x, y, z) { var s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
  function craftPt(p) {
    var a = 0.0065;
    return [p[0] + (vh(p[0], p[1], p[2]) - 0.5) * 2 * a, p[1] + (vh(p[1], p[2], p[0]) - 0.5) * 1.2 * a, p[2] + (vh(p[2], p[0], p[1]) - 0.5) * 2 * a];
  }
  /* how far a point on a plant moves in the wind: nothing at the very root, then more
   * the higher it stands - the same rule for leaves, stems, trunks, fruit and blossoms, so a whole
   * plant moves as one and nothing on it floats off */
  function swayW(up) { return Math.min(0.32, Math.max(0, up - 0.04) * 0.08); }
  G.prototype.tri = function (a, b, c, col) {
    if (this.swayBase !== undefined && this.swayBase !== null) {
      var L = this.leaf || (this.leaf = new G()); if (!L.sw) L.sw = [];
      var n0 = L.p.length, base = this.swayBase; L.tag = this.tag;
      L.tri(a, b, c, col);
      for (var q = n0; q < L.p.length; q += 3) L.sw.push(swayW(L.p[q + 1] - base));
      return;
    }
    var craft = CRAFT.on && !this.noCraft;
    if (craft) { a = craftPt(a); b = craftPt(b); c = craftPt(c); }
    var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    this.p.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.tg.push(this.tag, this.tag, this.tag);
    this.n.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    if (!craft) { this.c.push(col[0], col[1], col[2], col[0], col[1], col[2], col[0], col[1], col[2]); return; }
    var side = Math.abs(ny) < 0.6, self = this;
    [a, b, c].forEach(function (q) {
      var f = 1 + (vh(q[2], q[0], q[1]) - 0.5) * 0.07;
      if (side) { var up = q[1] - craftGround(q[0], q[2]); if (up < 0.45) f *= 0.72 + 0.28 * Math.max(0, up / 0.45); }
      self.c.push(col[0] * f, col[1] * f, col[2] * f);
    });
  };  G.prototype.quad = function (a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); };
  /* hanging cloth (laundry, bunting, banners, valances): drawn into the breeze layer, pinned
   * along its top edge and swinging more toward its free bottom edge */
  G.prototype.clothCard = function (a, b, c, d, col, amp, pinY, len) {
    var L = this.leaf || (this.leaf = new G()); if (!L.sw) L.sw = [];
    var n0 = L.p.length; L.card(a, b, c, d, col);
    var top = pinY !== undefined ? pinY : Math.max(a[1], b[1], c[1], d[1]), bot = Math.min(a[1], b[1], c[1], d[1]), h = len || (top - bot) || 1;
    for (var i = n0; i < L.p.length; i += 3) L.sw.push(amp * Math.min(1, (top - L.p[i + 1]) / h));
  };
  /* two-sided thin card (cloth, flags): both windings */
  G.prototype.card = function (a, b, c, d, col) { this.quad(a, b, c, d, col); this.quad(a, d, c, b, shade(col, 0.88)); };

  /* a frame: a point on the ground and a yaw. Local +z is "forward". */
  function F(x, y, z, yaw) { return { x: x, y: y, z: z, c: Math.cos(yaw || 0), s: Math.sin(yaw || 0), yaw: yaw || 0 }; }
  function P(f, lx, ly, lz) { return [f.x + lx * f.c + lz * f.s, f.y + ly, f.z - lx * f.s + lz * f.c]; }

  /* an axis-aligned box in a frame: centre (cx, y0..y0+h, cz), size w × h × d */
  G.prototype.box = function (f, cx, y0, cz, w, h, d, col, top) {
    var x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2, y1 = y0 + h;
    var a = P(f, x0, y0, z1), b = P(f, x1, y0, z1), c = P(f, x1, y1, z1), dd = P(f, x0, y1, z1);
    var e = P(f, x0, y0, z0), g = P(f, x1, y0, z0), hh = P(f, x1, y1, z0), i = P(f, x0, y1, z0);
    var side = col, tp = top || col;
    this.quad(a, b, c, dd, side);                 /* front */
    this.quad(g, e, i, hh, shade(side, 0.92));    /* back */
    this.quad(e, a, dd, i, shade(side, 0.96));    /* left */
    this.quad(b, g, hh, c, shade(side, 0.96));    /* right */
    this.quad(dd, c, hh, i, tp);                  /* top */
  };
  /* a beam between two world points, square section w */
  G.prototype.beam = function (p0, p1, w, col) {
    var dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2], L = Math.hypot(dx, dy, dz);
    if (L < 1e-4) return;
    var ax = [dx / L, dy / L, dz / L];
    var up = Math.abs(ax[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    var u = [ax[1] * up[2] - ax[2] * up[1], ax[2] * up[0] - ax[0] * up[2], ax[0] * up[1] - ax[1] * up[0]];
    var ul = Math.hypot(u[0], u[1], u[2]); u = [u[0] / ul * w / 2, u[1] / ul * w / 2, u[2] / ul * w / 2];
    var v = [ax[1] * u[2] - ax[2] * u[1], ax[2] * u[0] - ax[0] * u[2], ax[0] * u[1] - ax[1] * u[0]];
    function q(p, su, sv) { return [p[0] + u[0] * su + v[0] * sv, p[1] + u[1] * su + v[1] * sv, p[2] + u[2] * su + v[2] * sv]; }
    var A = [q(p0, -1, -1), q(p0, 1, -1), q(p0, 1, 1), q(p0, -1, 1)], B = [q(p1, -1, -1), q(p1, 1, -1), q(p1, 1, 1), q(p1, -1, 1)];
    for (var k = 0; k < 4; k++) { var k2 = (k + 1) % 4; this.quad(A[k], A[k2], B[k2], B[k], shade(col, k % 2 ? 0.9 : 1)); }
  };
  /* an upright prism (cylinder) */
  G.prototype.cyl = function (f, cx, y0, cz, r0, r1, h, seg, col, top, noTop) {
    var i, a0, a1, rows = [];
    for (i = 0; i < seg; i++) {
      a0 = i / seg * Math.PI * 2; a1 = (i + 1) / seg * Math.PI * 2;
      var p0 = P(f, cx + Math.cos(a0) * r0, y0, cz + Math.sin(a0) * r0), p1 = P(f, cx + Math.cos(a1) * r0, y0, cz + Math.sin(a1) * r0);
      var q0 = P(f, cx + Math.cos(a0) * r1, y0 + h, cz + Math.sin(a0) * r1), q1 = P(f, cx + Math.cos(a1) * r1, y0 + h, cz + Math.sin(a1) * r1);
      this.quad(p1, p0, q0, q1, shade(col, 0.9 + 0.1 * Math.cos(a0)));
      if (!noTop && r1 > 0.001) this.tri(P(f, cx, y0 + h, cz), q1, q0, top || col);
    }
  };
  /* a horizontal cylinder (a log), axis along the frame's x */
  G.prototype.log = function (f, cx, cy, cz, r, len, col, endCol) {
    var seg = 6, i;
    for (i = 0; i < seg; i++) {
      var a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      var y0 = cy + Math.sin(a0) * r, z0 = cz + Math.cos(a0) * r, y1 = cy + Math.sin(a1) * r, z1 = cz + Math.cos(a1) * r;
      var A = P(f, cx - len / 2, y0, z0), B = P(f, cx + len / 2, y0, z0), Cc = P(f, cx + len / 2, y1, z1), D = P(f, cx - len / 2, y1, z1);
      this.quad(A, B, Cc, D, shade(col, 0.88 + 0.12 * Math.sin(a0)));
      this.tri(P(f, cx + len / 2, cy, cz), Cc, B, endCol || col);
      this.tri(P(f, cx - len / 2, cy, cz), A, D, endCol || col);
    }
  };
  /* a low-poly blob (leaves, flowers, hens, sacks): a squashed octahedron-ish lathe */
  G.prototype.blob = function (f, cx, cy, cz, rx, ry, rz, col, jit) {
    var seg = 6, rings = [[-1, 0.0], [-0.55, 0.85], [0.25, 1.0], [0.85, 0.55], [1, 0]];
    var i, k, pts = [];
    for (k = 0; k < rings.length; k++) {
      var row = [];
      for (i = 0; i < seg; i++) {
        var a = i / seg * Math.PI * 2 + k * 0.35, w = rings[k][1] * (1 + (jit || 0) * Math.sin(a * 3 + k));
        row.push(P(f, cx + Math.cos(a) * rx * w, cy + rings[k][0] * ry, cz + Math.sin(a) * rz * w));
      }
      pts.push(row);
    }
    for (k = 0; k < rings.length - 1; k++) for (i = 0; i < seg; i++) {
      var i2 = (i + 1) % seg;
      this.quad(pts[k][i2], pts[k][i], pts[k + 1][i], pts[k + 1][i2], shade(col, 0.82 + 0.06 * k));
    }
  };
  /* a rounded crown of leaves: an ellipsoid with soft (smooth) normals, a touch darker
   * underneath, so canopies match the engine's rounded trees */
  /* a point on the skin of a leaf ball as leafBall really draws it (its lobes included), pulled in
   * by 'sink' - so fruit and blossoms sit in the leaves instead of hovering off the lumps */
  function onBall(b, a, phi, sink) {
    var k = (phi + Math.PI / 2) / Math.PI * 6, j = 1 + (b[7] || 0) * Math.sin(a * 3 + k * 1.7) * (k > 0.5 && k < 5.5 ? 1 : 0);
    j *= sink; return [b[0] + Math.cos(a) * Math.cos(phi) * b[3] * j, b[1] + Math.sin(phi) * b[4] * j, b[2] + Math.sin(a) * Math.cos(phi) * b[5] * j];
  }
  /* a fruit hanging in the leaves: round body, a dimple of shade, a short stalk up into the crown */
  G.prototype.fruit = function (f, q, rr, col) {
    this.blob(f, q[0], q[1], q[2], rr, rr * 0.92, rr, col, 0.04);
    this.blob(f, q[0], q[1] + rr * 0.78, q[2], rr * 0.35, rr * 0.18, rr * 0.35, shade(col, 0.7), 0);
    this.beam(P(f, q[0], q[1] + rr * 0.8, q[2]), P(f, q[0] + rr * 0.15, q[1] + rr * 2.1, q[2]), rr * 0.22, lin(0x4A3A22));
  };
  /* a blossom set into the leaves: a flat cup of petals with a darker eye */
  G.prototype.blossom = function (f, q, rr, col) {
    this.blob(f, q[0], q[1], q[2], rr, rr * 0.55, rr, col, 0.18);
    this.blob(f, q[0], q[1] + rr * 0.42, q[2], rr * 0.32, rr * 0.2, rr * 0.32, shade(col, 0.62), 0);
  };
  G.prototype.leafBall = function (f, cx, cy, cz, rx, ry, rz, col, jit) {
    var seg = 8, rows = 6, i, k, pts = [], nrm = [], cols = [];
    for (k = 0; k <= rows; k++) {
      var v = k / rows, phi = -Math.PI / 2 + v * Math.PI, cy2 = Math.sin(phi), w = Math.cos(phi);
      var rowP = [], rowN = [], cc = shade(col, 0.72 + 0.36 * v);
      for (i = 0; i < seg; i++) {
        var a = i / seg * Math.PI * 2 + k * 0.4, j = 1 + (jit || 0) * Math.sin(a * 3 + k * 1.7) * (k > 0 && k < rows ? 1 : 0);
        var lx = Math.cos(a) * w * j, ly = cy2, lz = Math.sin(a) * w * j;
        rowP.push(P(f, cx + lx * rx, cy + ly * ry * (k === 0 ? 0.8 : 1), cz + lz * rz));
        var nx = lx / rx, ny = ly / ry, nz = lz / rz, l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
        rowN.push([nx * f.c + nz * f.s, ny, -nx * f.s + nz * f.c]);
      }
      pts.push(rowP); nrm.push(rowN); cols.push(cc);
    }
    /* crowns live in the chunk's foliage layer, which sways in the wind like the engine's trees */
    var self = this.leaf || (this.leaf = new G()), base = this.swayBase != null ? this.swayBase : f.y;
    if (!self.sw) self.sw = [];
    function v3(p, n, c) { self.p.push(p[0], p[1], p[2]); self.n.push(n[0], n[1], n[2]); self.c.push(c[0], c[1], c[2]); self.tg.push(self.tag); self.sw.push(swayW(p[1] - base)); }
    for (k = 0; k < rows; k++) for (i = 0; i < seg; i++) {
      var i2 = (i + 1) % seg;
      var A = [pts[k][i2], nrm[k][i2], cols[k]], B = [pts[k][i], nrm[k][i], cols[k]], Cc = [pts[k + 1][i], nrm[k + 1][i], cols[k + 1]], D = [pts[k + 1][i2], nrm[k + 1][i2], cols[k + 1]];
      [A, B, Cc, A, Cc, D].forEach(function (q) { v3(q[0], q[1], q[2]); });
    }
  };
  /* a triangle whose face is turned toward dir (so winding never decides what we see) */
  G.prototype.triTo = function (a, b, c, col, dx, dy, dz) {
    var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * dx + ny * dy + nz * dz < 0) this.tri(a, c, b, col); else this.tri(a, b, c, col);
  };
  /* A DRAPED STONE: an irregular flat stone laid on the ground. Every corner reads the
   * ground under it (hf), so it bends with the slope; a bevelled top and a short skirt that
   * tucks below the surface mean no edge ever floats and nothing is a cube. */
  G.prototype.drapeStone = function (cx, cz, rad, n, hf, lift, col, r, rot) {
    var TAU = Math.PI * 2, i, out = [], inn = [], low = [];
    var hc = hf(cx, cz), cTop = [cx, hc + lift, cz];
    for (i = 0; i < n; i++) {
      var a = (rot || 0) + i / n * TAU + (r() - 0.5) * 0.35, rr = rad * (0.82 + r() * 0.3);
      var x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr, h = hf(x, z);
      var ix = cx + (x - cx) * 0.62, iz = cz + (z - cz) * 0.62;
      out.push([x, h + lift * 0.3, z]); inn.push([ix, hf(ix, iz) + lift, iz]); low.push([x + (x - cx) * 0.06, h - 0.035, z + (z - cz) * 0.06]);
    }
    var bevel = shade(col, 0.9), side = shade(col, 0.72);
    for (i = 0; i < n; i++) {
      var j = (i + 1) % n, ox = (out[i][0] + out[j][0]) / 2 - cx, oz = (out[i][2] + out[j][2]) / 2 - cz;
      this.triTo(cTop, inn[i], inn[j], col, 0, 1, 0);
      this.triTo(inn[i], out[i], out[j], bevel, 0, 1, 0); this.triTo(inn[i], out[j], inn[j], bevel, 0, 1, 0);
      this.triTo(out[i], low[i], low[j], side, ox, 0, oz); this.triTo(out[i], low[j], out[j], side, ox, 0, oz);
    }
  };
  /* a worn strip laid on the ground (ruts, trodden lines): follows every bump */
  G.prototype.drapeStrip = function (x0, z0, x1, z1, w, hf, lift, col) {
    var L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 0.4)), px = -(z1 - z0) / L * w / 2, pz = (x1 - x0) / L * w / 2, prev = null;
    for (var i = 0; i <= n; i++) {
      var t = i / n, x = x0 + (x1 - x0) * t, z = z0 + (z1 - z0) * t;
      var A = [x - px, hf(x - px, z - pz) + lift, z - pz], B = [x + px, hf(x + px, z + pz) + lift, z + pz];
      if (prev) { this.triTo(prev[0], prev[1], B, col, 0, 1, 0); this.triTo(prev[0], B, A, col, 0, 1, 0); }
      prev = [A, B];
    }
  };
  /* A SOIL MOUND: a flat earthen top at topY under a prop, falling away on every side to
   * meet the terrain, so a prop on a slope is filled in beneath and never floats */
  G.prototype.mound = function (cx, cz, rad, topY, col, finish) {
    var TAU = Math.PI * 2, n = 10, i, top = [], foot = [], c = [cx, topY, cz], old = this.tag;
    this.tag = finish || 0;   /* a grassy bank: the engine's grass finish, not bare earth */
    for (i = 0; i < n; i++) {
      var a = i / n * TAU, x = cx + Math.cos(a) * rad, z = cz + Math.sin(a) * rad;
      top.push([x, Math.max(topY, hAt(x, z) + 0.01), z]);
      var drop = Math.max(0, topY - hAt(x, z)), fr = rad + 0.06 + drop * 0.6, fx = cx + Math.cos(a) * fr, fz = cz + Math.sin(a) * fr;
      foot.push([fx, hAt(fx, fz) - 0.04, fz]);
    }
    var side = shade(col, 0.85);
    for (i = 0; i < n; i++) {
      var j = (i + 1) % n, ox = Math.cos((i + 0.5) / n * TAU), oz = Math.sin((i + 0.5) / n * TAU);
      this.triTo(c, top[i], top[j], col, 0, 1, 0);
      this.triTo(top[i], foot[i], foot[j], side, ox, 0.6, oz); this.triTo(top[i], foot[j], top[j], side, ox, 0.6, oz);
    }
    this.tag = old;
  };
  /* a board with real thickness: a, b, c, d are its top corners (any slope); every face drawn */
  G.prototype.slab = function (a, b, c, d, th, col, top) {
    var dn = function (q) { return [q[0], q[1] - th, q[2]]; }, A = dn(a), B = dn(b), Cc = dn(c), D = dn(d);
    var mx = (a[0] + c[0]) / 2, mz = (a[2] + c[2]) / 2, side = shade(col, 0.82);
    this.triTo(a, b, c, top || col, 0, 1, 0); this.triTo(a, c, d, top || col, 0, 1, 0);
    this.triTo(A, B, Cc, shade(col, 0.7), 0, -1, 0); this.triTo(A, Cc, D, shade(col, 0.7), 0, -1, 0);
    var self = this;
    [[a, b, B, A], [b, c, Cc, B], [c, d, D, Cc], [d, a, A, D]].forEach(function (q) {
      var ox = (q[0][0] + q[1][0]) / 2 - mx, oz = (q[0][2] + q[1][2]) / 2 - mz;
      self.triTo(q[0], q[1], q[2], side, ox, 0, oz); self.triTo(q[0], q[2], q[3], side, ox, 0, oz);
    });
  };
  /* a frame for a part set off to one side: it stands on the ground under ITSELF (a stack or a
   * raised frame keeps its height; only a frame on the ground is brought down to the soil) */
  function partOn(f, x, z, yaw) {
    var p = P(f, x, 0, z), gc = hAt(f.x, f.z), y = f.y;
    if (Math.abs(f.y - gc) < 0.15) y = Math.min(f.y + (hAt(p[0], p[2]) - gc), hAt(p[0], p[2])) - 0.02;
    return F(p[0], y, p[2], f.yaw + (yaw || 0));
  }
  /* a rope that sags between two points; returns the sampled points */
  G.prototype.rope = function (p0, p1, sag, w, col, n) {
    n = n || 8; var pts = [], i;
    for (i = 0; i <= n; i++) {
      var t = i / n;
      pts.push([p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t - sag * 4 * t * (1 - t), p0[2] + (p1[2] - p0[2]) * t]);
    }
    for (i = 0; i < n; i++) this.beam(pts[i], pts[i + 1], w, col);
    return pts;
  };

  /* ---------------------------------------------------------------------
   * THE WORLD: grid, heights, buildings
   * ------------------------------------------------------------------- */
  var W = { res: 140, cell: 4, half: 280, grid: null, seaY: -1e9, owner: null, nogo: null, slots: null };
  function cellIdx(x, z) {
    var cx = Math.floor((x + W.half) / W.cell), cz = Math.floor((z + W.half) / W.cell);
    if (cx < 0 || cz < 0 || cx >= W.res || cz >= W.res) return -1;
    return cz * W.res + cx;
  }
  function hAt(x, z) { return S.engine.heightAt(x, z); }
  function groundMin(pts) { var m = 1e9; for (var i = 0; i < pts.length; i++) m = Math.min(m, hAt(pts[i][0], pts[i][1])); return m; }

  /* every building, read once per rebuild */
  function readBuilding(b, en) {
    var g = en.group, k = g && g.scale ? g.scale.x : 0.75;
    var yaw = g ? g.rotation.y : (b.rot || 0) * Math.PI / 4;
    var ox = g ? g.position.x : b.x, oy = g ? g.position.y : b.y, oz = g ? g.position.z : b.z;
    var box = en.__tcVBox, geo = en.body && en.body.geometry;
    if (!box || box.geo !== geo) {
      box = { geo: geo, x0: -2, x1: 2, z0: -2, z1: 2, H: 1.8, eave: 1.6 };
      if (geo && geo.attributes && geo.attributes.position) {
        var p = geo.attributes.position, i, mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
        for (i = 0; i < p.count; i++) {
          var y = p.getY(i);
          if (y < -0.05) continue;                       /* the plinth below ground does not count */
          var x = p.getX(i), z = p.getZ(i);
          if (x < mn[0]) mn[0] = x; if (x > mx[0]) mx[0] = x;
          if (y > mx[1]) mx[1] = y;
          if (z < mn[2]) mn[2] = z; if (z > mx[2]) mx[2] = z;
        }
        if (mx[0] > mn[0]) { box.x0 = mn[0] * k; box.x1 = mx[0] * k; box.z0 = mn[2] * k; box.z1 = mx[2] * k; box.H = mx[1] * k; }
        /* the stone plinth under the body (base vertices below the floor, near the body):
         * its outline and how deep it reaches, so the skirt can carry it down to the ground */
        var bg = en.base && en.base.geometry;
        box.plinth = null;
        if (bg && bg.attributes && bg.attributes.position && mx[0] > mn[0]) {
          var bp = bg.attributes.position, q0 = [1e9, 1e9], q1 = [-1e9, -1e9], bot = 0, nb = 0, j;
          for (j = 0; j < bp.count; j++) {
            var by = bp.getY(j), bx = bp.getX(j), bz = bp.getZ(j);
            if (by > -0.05 || by < -50) continue;
            if (bx < mn[0] - 0.6 || bx > mx[0] + 0.6 || bz < mn[2] - 0.6 || bz > mx[2] + 0.6) continue;
            nb++; if (by < bot) bot = by;
            if (bx < q0[0]) q0[0] = bx; if (bx > q1[0]) q1[0] = bx;
            if (bz < q0[1]) q0[1] = bz; if (bz > q1[1]) q1[1] = bz;
          }
          if (nb > 8) box.plinth = { x0: Math.max(q0[0], mn[0] - 0.4) * k, x1: Math.min(q1[0], mx[0] + 0.4) * k, z0: Math.max(q0[1], mn[2] - 0.4) * k, z1: Math.min(q1[1], mx[2] + 0.4) * k, bottom: bot * k };
          else box.plinth = { x0: mn[0] * k, x1: mx[0] * k, z0: mn[2] * k, z1: mx[2] * k, bottom: 0 };
        }
        /* the wall coat: the commonest light colour of the body */
        var bc = geo.attributes.color;
        if (bc) {
          var bins = {}, bestN = 0;
          for (i = 0; i < bc.count; i++) {
            var cr2 = bc.getX(i), cg2 = bc.getY(i), cb2 = bc.getZ(i);
            if (0.2126 * cr2 + 0.7152 * cg2 + 0.0722 * cb2 < 0.4) continue;
            var key = ((cr2 * 30) | 0) + ',' + ((cg2 * 30) | 0) + ',' + ((cb2 * 30) | 0);
            bins[key] = (bins[key] || 0) + 1;
            if (bins[key] > bestN) { bestN = bins[key]; box.wallCol = [cr2, cg2, cb2]; }
          }
        }
      }
      var rg = en.roof && en.roof.geometry;
      box.slope = null;
      if (rg && rg.attributes && rg.attributes.position && rg.attributes.position.count > 6) {
        var rp = rg.attributes.position, rn = rg.attributes.normal, ry = 1e9, rz0 = 1e9, rz1 = -1e9;
        for (i = 0; i < rp.count; i++) if (rp.getY(i) > -100) { ry = Math.min(ry, rp.getY(i)); rz0 = Math.min(rz0, rp.getZ(i)); rz1 = Math.max(rz1, rp.getZ(i)); }
        box.eave = ry < 1e8 ? ry * k : box.H;
        box.roofZ1 = rz1 * k;                 /* how far the roof reaches to the front: a porch reaches far */
        /* the lowest SLOPED tile (chimneys and vanes excluded): where the roof really begins */
        if (rg.attributes.normal) {
          var rnn = rg.attributes.normal, es = 1e9;
          for (i = 0; i < rp.count; i++) { var ny2 = Math.abs(rnn.getY(i)); if (ny2 > 0.3 && ny2 < 0.97 && rp.getY(i) > -100) es = Math.min(es, rp.getY(i)); }
          box.eaveSlope = es < 1e8 ? es * k : null;
          /* the ridge: the top of the sloped tiles, where birds sit */
          var top = -1e9, rx0 = 1e9, rx1 = -1e9, rzs = 0, rzn = 0;
          for (i = 0; i < rp.count; i++) { var n3 = Math.abs(rnn.getY(i)); if (n3 > 0.3 && n3 < 0.97 && rp.getY(i) > top) top = rp.getY(i); }
          for (i = 0; i < rp.count; i++) { var n4 = Math.abs(rnn.getY(i)); if (n4 > 0.3 && n4 < 0.97 && rp.getY(i) > top - 0.08) { rx0 = Math.min(rx0, rp.getX(i)); rx1 = Math.max(rx1, rp.getX(i)); rzs += rp.getZ(i); rzn++; } }
          box.ridge = top > -1e8 && rzn ? { y: top * k, x0: rx0 * k, x1: rx1 * k, z: rzs / rzn * k } : null;
        }
        /* the front slope, fitted as a line y = a + b z over the tiles that face up and forward
         * (chimneys, vanes and gable ends never answer that description) */
        if (rn) {
          var sn = 0, sz = 0, sy = 0, szz = 0, szy = 0, zc = (rz0 + rz1) / 2;
          for (i = 0; i < rp.count; i++) {
            if (rn.getZ(i) > 0.3 && rn.getY(i) > 0.3 && rp.getZ(i) > zc + 0.3 && Math.abs(rp.getX(i)) < (box.x1 - box.x0) / k * 0.4) {
              var zz = rp.getZ(i), yy = rp.getY(i);
              sn++; sz += zz; sy += yy; szz += zz * zz; szy += zz * yy;
            }
          }
          /* the tile colour the roofers gave this house (tc_royal paints before we read) */
          var rc = rg.attributes.color;
          if (rc) {
            var cr = 0, cg = 0, cb = 0, cn = 0;
            for (i = 0; i < rp.count; i++) {
              if (!(rn.getY(i) > 0.3 && Math.abs(rn.getZ(i)) > 0.3)) continue;
              var tr = rc.getX(i), tg = rc.getY(i), tb = rc.getZ(i);
              if (0.2126 * tr + 0.7152 * tg + 0.0722 * tb < 0.06) continue;     /* timber edges and battens are not tiles */
              cr += tr; cg += tg; cb += tb; cn++;
            }
            if (cn) box.roofCol = [cr / cn, cg / cn, cb / cn];
          }
          var det = sn * szz - sz * sz;
          if (sn >= 8 && Math.abs(det) > 1e-6) {
            var aa = (sy * szz - szy * sz) / det, bb = (sn * szy - sz * sy) / det;
            if (bb < -0.2 && bb > -2.5) box.slope = { a: aa * k, b: bb, zc: zc * k, zEave: rz1 * k, ridge: (aa + bb * zc) * k };
          }
        }
      } else box.eave = box.H;
      en.__tcVBox = box;
    }
    var R = {
      id: b.id, type: b.type, b: b, kingdom: b.kingdomId | 0,
      f: F(ox, oy, oz, yaw), x: ox, y: oy, z: oz, yaw: yaw,
      x0: box.x0, x1: box.x1, z0: box.z0, z1: box.z1, H: box.H, eave: box.eave, slope: box.slope, roofCol: box.roofCol, wallCol: box.wallCol, plinth: box.plinth, eaveSlope: box.eaveSlope, ridge: box.ridge, roofZ1: box.roofZ1, oy: oy,
      rects: safe(function () { return S.sim.buildingPlacementRects(b); }, []) || [],
      doorX: 0, hasDoor: false,
    };
    /* the door: the front stair lobe nearest the front wall */
    var best = -1e9;
    R.rects.forEach(function (q) {
      if (q.kind !== 'lobe' && q.kind !== 'yard') return;
      var l = toLocal(R, (q.x0 + q.x1) / 2, (q.z0 + q.z1) / 2);
      if (l[1] > best && l[1] > R.z1 - 0.5) { best = l[1]; R.doorX = l[0]; R.hasDoor = true; }
    });
    return R;
  }
  function toLocal(R, x, z) { var dx = x - R.x, dz = z - R.z; return [dx * R.f.c - dz * R.f.s, dx * R.f.s + dz * R.f.c]; }
  function toWorld(R, lx, lz) { return [R.x + lx * R.f.c + lz * R.f.s, R.z - lx * R.f.s + lz * R.f.c]; }

  /* the no-go map: every rect of every building (bodies, yards, stairs), by cell */
  function buildNogo(list) {
    var map = new Map();
    list.forEach(function (R) {
      R.rects.forEach(function (q) {
        var pad = q.kind === 'lobe' || q.kind === 'yard' ? 0.35 : 0.12;
        var r = { x0: q.x0 - pad, z0: q.z0 - pad, x1: q.x1 + pad, z1: q.z1 + pad, id: R.id, kind: q.kind };
        for (var x = r.x0; x <= r.x1 + W.cell; x += W.cell) for (var z = r.z0; z <= r.z1 + W.cell; z += W.cell) {
          var k = cellIdx(Math.min(x, r.x1), Math.min(z, r.z1));
          if (k < 0) continue;
          var a = map.get(k); if (!a) { a = []; map.set(k, a); }
          if (a.indexOf(r) < 0) a.push(r);
        }
      });
    });
    W.nogo = map;
  }
  function buildOwners(list) {
    var own = new Map();
    list.forEach(function (R) {
      var cells = safe(function () { return S.sim.blockedCellsOf(R.b); }, null);
      if (!cells || !cells.length) {
        var w = R.b.w || 1, d = R.b.d || 1, i, j;
        cells = [];
        for (i = 0; i < w; i++) for (j = 0; j < d; j++) cells.push((R.b.cz + j) * W.res + (R.b.cx + i));
      }
      for (var i2 = 0; i2 < cells.length; i2++) own.set(typeof cells[i2] === 'number' ? cells[i2] : cellIdx(cells[i2].x, cells[i2].z), R.id);
    });
    W.owner = own;
  }

  /* may a thing of radius r stand at (x, z)?
   *   self:  the building it belongs to (its own cells are fine, its body/yard/stairs are not)
   *   allow: ids whose bodies may be touched (the two houses a garden wall links)
   *   free:  the ground must be unclaimed land (a village nook) */
  function placeOK(x, z, r, self, o) {
    o = o || {};
    var pts = [[x, z], [x + r, z], [x - r, z], [x, z + r], [x, z - r]], i, k, hmin = 1e9, hmax = -1e9;
    for (i = 0; i < pts.length; i++) {
      var px = pts[i][0], pz = pts[i][1], idx = cellIdx(px, pz);
      if (idx < 0) return false;
      if (W.grid.road && W.grid.road[idx] && !o.overRoad) return false;
      if (W.grid.island && W.grid.island[idx] < 0) return false;
      var own = W.owner.get(idx);
      if (o.anyOwner) { /* beside a road: any plot's margin will do, its rects still keep us out */ }
      else if (o.free) { if (own !== undefined || (W.grid.blocked && W.grid.blocked[idx]) || (W.grid.plot && W.grid.plot[idx])) return false; }
      else if (own !== undefined && own !== self && !(o.allow && o.allow.indexOf(own) >= 0)) return false;
      else if (own === undefined && W.grid.plot && W.grid.plot[idx]) return false;
      var arr = W.nogo.get(idx);
      if (arr) for (k = 0; k < arr.length; k++) {
        var q = arr[k];
        if (o.allow && o.allow.indexOf(q.id) >= 0 && (q.kind === 'ground' || q.kind === 'air' || q.kind === 'yard')) continue;
        /* its own building: things may lean on the walls (only the centre must be outside the
         * body), the roof's air is no obstacle, and the front yard takes small things */
        if (q.id === self) {
          if (q.kind === 'air') continue;
          if (q.kind === 'ground' && i > 0) continue;
          if (q.kind === 'yard' && o.yardOK) continue;
        }
        if (px > q.x0 && px < q.x1 && pz > q.z0 && pz < q.z1) return false;
      }
      var h = hAt(px, pz);
      if (h < W.seaY + 0.25) return false;
      if (h < hmin) hmin = h; if (h > hmax) hmax = h;
    }
    if (hmax - hmin > (o.slope || 0.75) + r * 0.3) return false;
    /* not on a prop of THE MANY HOUSES, nor on one of ours */
    var hs = window.__tcHomes && window.__tcHomes.slotsIn, cidx = cellIdx(x, z);
    var lists = [W.slots.get(cidx)];
    if (hs) lists.push(safe(function () { return hs(cidx); }, null));
    for (k = 0; k < lists.length; k++) {
      var L = lists[k]; if (!L) continue;
      for (i = 0; i < L.length; i++) if (Math.hypot(L[i].x - x, L[i].z - z) < L[i].r + r * 0.9) return false;
    }
    return true;
  }
  /* HITBOXES: every solid prop gets a box in the engine's own collision system, so villagers
   * (and soldiers) walk round barrels, carts, stalls, benches, wells, trunks and lamp posts
   * instead of through them. Paths, flower beds and meadows stay walkable. */
  function solid(x, z, r) { if (W.solids) W.solids.push({ x0: x - r, z0: z - r, x1: x + r, z1: z + r, buildingId: 'tc_village' }); }
  function solidSeg(p0, p1, r) {
    var L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), n = Math.max(1, Math.ceil(L / 0.5));
    for (var i = 0; i <= n; i++) { var t = i / n; solid(p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t, r); }
  }
  function syncColliders(sim) {
    safe(function () {
      if (typeof sim.removeColliders !== 'function' || typeof sim.addCollider !== 'function') return;
      sim.removeColliders('tc_village');
      (W.solids || []).forEach(function (q) { sim.addCollider(q); });
    });
  }
  /* RAISED GROUND: the tops of farm and orchard beds are ground to walk on. The engine asks
   * one question for every walker's height (its stair surface); we answer it for the beds too. */
  function bedSurfaces(list) {
    var out = [];
    list.forEach(function (R) {
      if (R.type !== 'farm' && R.type !== 'orchard') return;
      var b = R.b, edge = R.type === 'farm' ? [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [1, 0], [0, 1], [-1, 0]] : [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0], [0, -1], [1, 0], [0, 1], [-1, 0]];
      for (var t = -4; t <= 4; t += 4) for (var s = -4; s <= 4; s += 4) {
        var top = -1e9;
        edge.forEach(function (q) { top = Math.max(top, hAt(b.x + s + 1.7 * q[0], b.z + t + 1.7 * q[1])); });
        out.push({ x0: b.x + s - 1.7, x1: b.x + s + 1.7, z0: b.z + t - 1.7, z1: b.z + t + 1.7, y: top + 0.24 + 0.01 });
      }
    });
    return out;
  }
  function hookSurfaces(sim) {
    if (!sim || typeof sim.stairSurfaceAt !== 'function' || sim.stairSurfaceAt.__tcv) return;
    var orig = sim.stairSurfaceAt;
    var f = function (x, z) {
      var v = orig.call(this, x, z);
      if (v !== null && v !== undefined) return v;
      var L = W.surfaces; if (!L) return v;
      for (var i = 0; i < L.length; i++) { var q = L[i]; if (x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1) return q.y; }
      return v;
    };
    f.__tcv = true; sim.stairSurfaceAt = f;
  }
  function claim(x, z, r) {
    var c0 = Math.floor((x - r + W.half) / W.cell), c1 = Math.floor((x + r + W.half) / W.cell);
    var r0 = Math.floor((z - r + W.half) / W.cell), r1 = Math.floor((z + r + W.half) / W.cell);
    for (var rr = r0; rr <= r1; rr++) for (var cc = c0; cc <= c1; cc++) {
      var k = rr * W.res + cc, a = W.slots.get(k);
      if (!a) { a = []; W.slots.set(k, a); }
      a.push({ x: x, z: z, r: r });
    }
  }
  /* a segment on the ground is clear (walls, fences, hedges) */
  function segOK(p0, p1, self, o) {
    var L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), n = Math.max(2, Math.ceil(L / 0.5)), i;
    for (i = 0; i <= n; i++) {
      var t = i / n, x = p0[0] + (p1[0] - p0[0]) * t, z = p0[1] + (p1[1] - p0[1]) * t;
      if (!placeOK(x, z, 0.15, self, o)) return false;
    }
    return true;
  }
  function claimSeg(p0, p1, r) {
    var L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), n = Math.max(1, Math.ceil(L / 0.6));
    for (var i = 0; i <= n; i++) { var t = i / n; claim(p0[0] + (p1[0] - p0[0]) * t, p0[1] + (p1[1] - p0[1]) * t, r); }
  }

  /* SEATING: the height a prop of radius r stands at. On flat ground it sits flush; on a
   * slope it stands at the highest point and a mound of earth fills in beneath it, down to
   * the terrain on every side, so nothing floats and nothing is sunk into the hill. */
  function seat(x, z, r) {
    var mx = -1e9, mn = 1e9, i, h;
    for (i = 0; i <= 8; i++) {
      var a = i / 8 * Math.PI * 2, d = i === 8 ? 0 : r;
      h = hAt(x + Math.cos(a) * d, z + Math.sin(a) * d); if (h > mx) mx = h; if (h < mn) mn = h;
    }
    if (mx - mn < 0.08) return (mx + mn) / 2;
    if (W.gOf) W.gOf(x, z).mound(x, z, r * 1.05, mx, lin(0x6F8A3C));
    return mx;
  }
  /* a frame for a prop at (x, z), standing on the lowest ground under its footprint */
  function onGround(x, z, yaw, r) {
    return F(x, seat(x, z, r), z, yaw);
  }

  /* ---------------------------------------------------------------------
   * THE LIGHT POOLS — every lamp, lantern, torch and forge throws a soft warm
   * pool of light on the ground around it, fading in as the sun goes down.
   * ------------------------------------------------------------------- */
  W.lights = [];
  function addLight(x, z, r, k) { W.lights.push([x, z, r, k]); }
  function buildPools() {
    if (!W.lights.length) return null;
    var T = S.T, basic = null;
    S.engine.scene.traverse(function (o) { if (!basic && o.material && o.material.type === 'MeshBasicMaterial') basic = o.material.constructor; });
    if (!basic) return null;
    var pos = [], col = [], seg = 14, i, k;
    W.lights.forEach(function (L) {
      var x = L[0], z = L[1], R = L[2], s = L[3];
      var rings = [[0, 1.0], [0.35, 0.62], [0.7, 0.22], [1.0, 0]];
      var pts = rings.map(function (rg) {
        var row = [];
        for (i = 0; i < seg; i++) {
          var a = i / seg * Math.PI * 2, px = x + Math.cos(a) * R * rg[0], pz = z + Math.sin(a) * R * rg[0];
          row.push([px, hAt(px, pz) + 0.07, pz, rg[1] * s]);
        }
        return row;
      });
      for (k = 0; k < rings.length - 1; k++) for (i = 0; i < seg; i++) {
        var i2 = (i + 1) % seg, A = pts[k][i], B = pts[k][i2], Cc = pts[k + 1][i2], D = pts[k + 1][i];
        [A, Cc, B, A, D, Cc].forEach(function (p) {
          pos.push(p[0], p[1], p[2]);
          col.push(1.5 * p[3], 0.8 * p[3], 0.28 * p[3]);
        });
      }
    });
    var geo = new T.BufferGeometry();
    geo.setIndex(null);
    Object.keys(geo.attributes).forEach(function (a) { geo.deleteAttribute(a); });
    geo.clearGroups();
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(pos), 3));
    geo.setAttribute('color', new T.BufferAttribute(new Float32Array(col), 3));
    geo.computeBoundingSphere();
    var mat = new basic({ vertexColors: true, transparent: true, depthWrite: false, opacity: 0 });
    mat.blending = 2;                                    /* AdditiveBlending */
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -2;
    mat.toneMapped = false;
    var m = new T.Mesh(geo, mat);
    m.name = 'tc_village_pools'; m.renderOrder = 2; m.frustumCulled = false;
    m.matrixAutoUpdate = false; m.updateMatrix();
    m.onBeforeRender = function () {
      var day = 1;
      try { day = window.__tcRoyal ? window.__tcRoyal.day : 1; } catch (e) {}
      mat.opacity = Math.max(0, Math.min(1, (1 - day) * 1.15));
      m.visible = true;
    };
    return m;
  }

  /* ---------------------------------------------------------------------
   * THE PROP KIT — every piece drawn in its own frame (+z = facing out)
   * ------------------------------------------------------------------- */
  var K = {};
  /* a market stall: +z is the customer side. kind: veg | bread | fish | pots | cloth | apples */
  /* a woven basket: a flared body with darker weave bands, a thick rim, heaped with produce */
  K.basket = function (g, f, x, y, z, rad, fillCol, r) {
    var straw = C.straw, dark = shade(C.straw, 0.72);
    g.cyl(f, x, y, z, rad * 0.78, rad, rad * 0.75, 9, straw, straw, true);
    g.cyl(f, x, y + rad * 0.2, z, rad * 0.86, rad * 0.88, rad * 0.07, 9, dark, dark, true);
    g.cyl(f, x, y + rad * 0.45, z, rad * 0.93, rad * 0.95, rad * 0.07, 9, dark, dark, true);
    g.cyl(f, x, y + rad * 0.72, z, rad * 1.04, rad * 1.04, rad * 0.12, 9, shade(straw, 1.08), shade(straw, 1.1), true);
    g.cyl(f, x, y + rad * 0.05, z, rad * 0.8, rad * 0.8, 0.01, 9, dark, dark);
    if (fillCol) for (var j = 0; j < 7; j++) { var a = j / 7 * 6.28 + r(), d = j ? rad * 0.5 : 0; g.blob(f, x + Math.cos(a) * d, y + rad * 0.78 + (j ? 0 : rad * 0.18), z + Math.sin(a) * d, rad * 0.34, rad * 0.3, rad * 0.34, j % 3 ? fillCol : shade(fillCol, 0.85), 0.1); }
  };
  K.stall = function (g, f, kind, r) {
    var i, j, stripe = pick([lin(0xB4453A), lin(0x4F6E8C), lin(0x5F7F4A), lin(0xC08A3A), lin(0x7A4E6E)], r), cream = lin(0xE6DCC4);
    /* posts, back ones taller so the awning sheds rain toward the street */
    [[-0.86, -0.5, 2.1], [0.86, -0.5, 2.1], [-0.86, 0.62, 1.82], [0.86, 0.62, 1.82]].forEach(function (q) { g.box(f, q[0], 0, q[1], 0.08, q[2], 0.08, C.timber, C.timberTop); });
    /* the counter: plank front, a top board that overhangs, a shelf under it */
    g.box(f, 0, 0, 0.3, 1.66, 0.72, 0.5, C.plank, C.wood);
    for (i = 0; i < 5; i++) g.box(f, -0.66 + i * 0.33, 0.02, 0.556, 0.02, 0.68, 0.01, C.timber);
    g.box(f, 0, 0.72, 0.32, 1.8, 0.06, 0.62, C.woodLight, C.woodLight);
    g.box(f, 0, 0.3, -0.32, 1.6, 0.05, 0.36, C.wood, C.woodLight);
    /* the cover: a striped awning, a little plank roof, or plain weathered canvas */
    var n = 7, cover = Math.floor(r() * 3);
    if (cover === 1) {
      /* boards laid down the slope on two purlins, a fascia at the front */
      g.box(f, 0, 2.05, -0.55, 2.1, 0.08, 0.08, C.timber, C.timberTop); g.box(f, 0, 1.78, 0.78, 2.1, 0.08, 0.08, C.timber, C.timberTop);
      for (i = 0; i < 9; i++) {
        var bx0 = -1.08 + i * 2.16 / 9, bx1 = bx0 + 2.16 / 9 - 0.01, bc = shade(C.plank, 0.86 + 0.08 * ((i * 7) % 3));
        g.slab(P(f, bx0, 2.18 + 0.01 * (i % 2), -0.66), P(f, bx1, 2.18 + 0.01 * (i % 2), -0.66), P(f, bx1, 1.86, 0.92), P(f, bx0, 1.86, 0.92), 0.035, bc, shade(bc, 1.06));
      }
      g.box(f, 0, 1.76, 0.92, 2.2, 0.1, 0.03, C.wood, C.woodLight);
    } else {
      var canvas = lin(0xD8CCB0);
      for (i = 0; i < n; i++) {
        var x0 = -1.0 + i * 2.0 / n, x1 = x0 + 2.0 / n, col = cover === 2 ? shade(canvas, 0.94 + 0.06 * (i % 2)) : (i % 2 ? cream : stripe);
        g.card(P(f, x0, 2.14, -0.62), P(f, x1, 2.14, -0.62), P(f, x1, 1.8, 0.86), P(f, x0, 1.8, 0.86), col);
        if (cover === 0) g.clothCard(P(f, x0, 1.8, 0.86), P(f, x1, 1.8, 0.86), P(f, x1, 1.64, 0.88), P(f, (x0 + x1) / 2, 1.58, 0.88), col, 0.05);
      }
      /* plain canvas is tied down at the front with two guy ropes */
      if (cover === 2) [-1, 1].forEach(function (sd) { g.beam(P(f, sd * 1.0, 1.8, 0.86), P(f, sd * 1.25, 0, 1.45), 0.012, C.rope); g.box(f, sd * 1.25, -0.05, 1.45, 0.05, 0.16, 0.05, C.wood); });
    }
    /* the goods on the counter */
    var top = 0.75;
    if (kind === 'bread') {
      for (i = 0; i < 7; i++) g.blob(f, -0.7 + i * 0.23, top + 0.06, 0.25 + (i % 2) * 0.14, 0.1, 0.06, 0.07, i % 3 ? C.bread : shade(C.bread, 0.8), 0.1);
      K.basket(g, f, 0.55, top, 0.38, 0.15, C.bread, r);
    } else if (kind === 'fish') {
      g.box(f, 0, top, 0.32, 1.5, 0.04, 0.48, lin(0xBFC6C2), lin(0xD7DCD6));
      for (i = 0; i < 10; i++) { var fx = -0.6 + (i % 5) * 0.3, fz = i < 5 ? 0.2 : 0.42; K.fish(g, F(P(f, fx, 0, fz)[0], f.y + top + 0.04, P(f, fx, 0, fz)[2], f.yaw + (i % 2 ? Math.PI : 0) + (r() - 0.5) * 0.3), 0.9 + r() * 0.25, r); }
      /* a string of fish hung from the awning's front bar, each tied by the tail */
      for (i = 0; i < 3; i++) { var hx = 0.35 + i * 0.16, hz = 0.74, hy = 1.8 - (hz - 0.62) * 0.5;
        g.beam(P(f, hx, hy, hz), P(f, hx, hy - 0.16, hz), 0.008, lin(0x6B5B45));
        K.fish(g, F(P(f, hx, 0, hz)[0], f.y + hy - 0.28, P(f, hx, 0, hz)[2], f.yaw), 0.85, r, true); }
    } else if (kind === 'pots') {
      for (i = 0; i < 5; i++) { var px = -0.64 + i * 0.32, ph = 0.14 + r() * 0.12; g.cyl(f, px, top, 0.32, 0.08 + r() * 0.04, 0.11, ph, 7, i % 2 ? C.tile : C.tileDark, shade(C.tile, 0.7), true); g.cyl(f, px, top + ph, 0.32, 0.11, 0.07, 0.04, 7, C.tile, shade(C.tile, 0.6)); }
    } else if (kind === 'cloth') {
      var bf = F(f.x, f.y, f.z, f.yaw + Math.PI / 2);
      for (i = 0; i < 4; i++) { var bc = C.cloth[i % C.cloth.length], bx = -0.7 + i * 0.17; g.log(bf, -0.32, top + 0.065, bx, 0.065, 0.42, bc, shade(bc, 0.7)); }
      for (i = 0; i < 2; i++) { var sx = 0.2 + i * 0.36, nl = 3 + i;
        for (var l = 0; l < nl; l++) { var lc = C.cloth[(i * 2 + l) % C.cloth.length]; g.box(f, sx + (r() - 0.5) * 0.03, top + l * 0.045, 0.32 + (r() - 0.5) * 0.03, 0.3, 0.04, 0.34, lc, shade(lc, 1.06)); g.box(f, sx, top + l * 0.045 + 0.008, 0.49, 0.3, 0.025, 0.012, shade(lc, 0.72)); } }
      g.clothCard(P(f, -0.8, 1.62, 0.6), P(f, -0.4, 1.62, 0.6), P(f, -0.4, 1.1, 0.6), P(f, -0.8, 1.1, 0.6), pick(C.cloth, r), 0.08);
    } else {
      /* produce in shallow baskets */
      var prod = kind === 'apples' ? [lin(0x9E2E25), lin(0xB8452C), lin(0x7F9A3A)] : [lin(0xC0582E), lin(0x6F9A47), lin(0xD8C27A), lin(0x7C3A4C)];
      for (i = 0; i < 4; i++) {
        var bx = -0.6 + i * 0.4, bc = prod[i % prod.length];
        K.basket(g, f, bx, top, 0.32, 0.16, bc, r);
      }
    }
    /* stock around the stall: crates, a basket, a barrel, the keeper's stool */
    K.crate(g, f, 1.18, 0.05, 0.42, 0.2);
    if (r() < 0.6) K.crate(g, F(P(f, 1.18, 0, 0.05)[0], f.y + 0.42, P(f, 1.18, 0, 0.05)[2], f.yaw), 0, 0, 0.34, -0.3);
    if (r() < 0.7) K.barrel(g, f, -1.2, -0.1, 0.9);
    K.basket(g, f, 0.62, 0, 0.98, 0.21, kind === 'apples' ? lin(0x9E2E25) : lin(0xC0582E), r);
    g.cyl(f, -0.3, 0, -0.75, 0.14, 0.14, 0.42, 6, C.wood, C.woodLight);
  };

  /* a fish: a slim body, a darker back, a forked tail, a round eye (f at its belly, +z forward
   * along the fish) - lying flat, or hanging head-down from a string by its tail */
  K.fish = function (g, f, s, r, hang) {
    var c = pick([lin(0x9AA4A6), lin(0xA9B0A6), lin(0x8C8E7E)], r), back = shade(c, 0.62);
    if (hang) {
      g.blob(f, 0, -0.11 * s, 0, 0.04 * s, 0.11 * s, 0.025 * s, c, 0.05);
      g.blob(f, 0, -0.1 * s, -0.012 * s, 0.03 * s, 0.09 * s, 0.014 * s, back, 0);
      g.tri(P(f, 0, 0.0, 0), P(f, -0.05 * s, 0.07 * s, 0), P(f, 0.05 * s, 0.07 * s, 0), shade(back, 1.1));
      g.tri(P(f, 0, 0.0, 0), P(f, 0.05 * s, 0.07 * s, 0), P(f, -0.05 * s, 0.07 * s, 0), shade(back, 1.1));
      g.blob(f, 0.0, -0.19 * s, 0.022 * s, 0.01 * s, 0.01 * s, 0.006 * s, lin(0x1C1A18), 0);
      return;
    }
    g.blob(f, 0, 0.025 * s, 0, 0.04 * s, 0.028 * s, 0.12 * s, c, 0.05);
    g.blob(f, 0, 0.04 * s, -0.01 * s, 0.022 * s, 0.014 * s, 0.1 * s, back, 0);
    var t0 = P(f, 0, 0.03 * s, -0.11 * s), t1 = P(f, -0.006 * s, 0.075 * s, -0.19 * s), t2 = P(f, -0.006 * s, -0.005 * s, -0.19 * s);
    g.tri(t0, t1, t2, shade(back, 1.1)); g.tri(t0, t2, t1, shade(back, 1.1));
    g.blob(f, 0.03 * s, 0.035 * s, 0.085 * s, 0.008 * s, 0.01 * s, 0.01 * s, lin(0x1C1A18), 0);
  };
  /* a terracotta pot with a clipped shrub (it sways with the garden) */
  K.pot = function (g, f, r) {
    g.cyl(f, 0, 0, 0, 0.13, 0.17, 0.26, 7, C.tile, shade(C.tile, 0.75), true);
    g.cyl(f, 0, 0.26, 0, 0.18, 0.18, 0.04, 7, shade(C.tile, 1.08), shade(C.tile, 0.7));
    /* the clay pot stands still; the plant in it moves, blossoms and all */
    var sb = g.swayBase; g.swayBase = f.y + 0.26;
    var pb = [0, 0.5, 0, 0.2, 0.24, 0.2, 0, 0.05], pc = pick(C.bloom, r);
    g.leafBall(f, 0, 0.5, 0, 0.2, 0.24, 0.2, r() < 0.5 ? C.hedge : C.leafDark, 0.05);
    if (r() < 0.4) for (var i = 0; i < 5; i++) g.blossom(f, onBall(pb, i / 5 * 6.28 + r(), 0.1 + r() * 0.9, 0.93), 0.042, pc);
    g.swayBase = sb;
  };
  K.flowerBed = function (g, f, len, r) {
    if (W.flowerSpots) W.flowerSpots.push([f.x, f.y, f.z]);
    var d = 0.5, i;
    /* a flat bed of dark soil, edged all round with small field stones set close together */
    g.tag = 3; g.box(f, 0, -0.05, 0, len, 0.13, d, C.soilDark, C.soil); g.tag = 0;
    var edge = [];
    for (i = 0; i <= Math.round(len / 0.12); i++) { var ex = -len / 2 + i * len / Math.round(len / 0.12); edge.push([ex, -d / 2 - 0.02], [ex, d / 2 + 0.02]); }
    for (i = 1; i < Math.round(d / 0.12); i++) { var ez = -d / 2 + i * d / Math.round(d / 0.12); edge.push([-len / 2 - 0.02, ez], [len / 2 + 0.02, ez]); }
    edge.forEach(function (q) { g.blob(f, q[0] + (r() - 0.5) * 0.02, 0.035, q[1] + (r() - 0.5) * 0.02, 0.055 + r() * 0.02, 0.04 + r() * 0.015, 0.05 + r() * 0.015, pick([C.stone, lin(0x9A968E), lin(0xA8A49A), C.stoneDark], r), 0.12); });
    /* plants: many small fresh clumps, flowers in drifts of one colour, a few tall spires */
    var greens = [C.leafLight, C.leaf, lin(0x7DA651)], c1 = pick(C.bloom, r), c2 = pick(C.bloom, r);
    var cols = Math.max(3, Math.round(len / 0.17));
    for (i = 0; i < cols; i++) for (var row = 0; row < 2; row++) {
      var x = -len / 2 + 0.1 + (i + 0.5) / cols * (len - 0.2) + (r() - 0.5) * 0.05, z = (row ? 0.1 : -0.1) + (r() - 0.5) * 0.05;
      var sz = 0.065 + r() * 0.035, drift = x < (r() - 0.5) * 0.3 ? c1 : c2;
      g.leafBall(f, x, 0.08 + sz * 0.7, z, sz * 1.1, sz, sz * 1.1, pick(greens, r), 0.18);
      var nf = 2 + Math.floor(r() * 3);
      for (var k = 0; k < nf; k++) {
        var fx = x + (r() - 0.5) * 0.09, fz = z + (r() - 0.5) * 0.09, fh = 0.12 + sz * 1.5 + r() * 0.06;
        g.blob(f, fx, fh, fz, 0.026, 0.02, 0.026, k === 0 ? shade(drift, 1.1) : drift, 0);
      }
      if (row === 0 && r() < 0.22) {                                         /* a spire: foxglove or hollyhock */
        var top = 0.38 + r() * 0.16;
        g.beam(P(f, x, 0.1, z), P(f, x, top, z), 0.014, C.leafDark);
        for (var b = 0; b < 5; b++) g.blob(f, x, top - b * 0.055, z, 0.026, 0.024, 0.026, b % 2 ? drift : shade(drift, 0.85), 0);
      }
    }
  };
  K.bench = function (g, f) {
    /* two seats folk can sit on (facing the bench's front, +z) */
    if (W.benches) [-0.27, 0.27].forEach(function (sx) { var p = P(f, sx, 0, 0.04), q = P(f, sx, 0, 0.62); W.benches.push({ x: p[0], z: p[2], y: f.y + 0.405, yaw: f.yaw, ax: q[0], az: q[2], busy: 0 }); });
    [-0.085, 0.085].forEach(function (z) { g.box(f, 0, 0.36, z, 1.12, 0.045, 0.15, C.wood, C.woodLight); });   /* two seat boards */
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) { g.beam(P(f, sx * 0.43, 0.37, sz * 0.09), P(f, sx * 0.5, 0, sz * 0.15), 0.055, C.timber); });  /* splayed legs */
      g.box(f, sx * 0.46, 0.13, 0, 0.05, 0.05, 0.3, C.timber);                              /* cross rail */
      g.beam(P(f, sx * 0.47, 0.38, -0.14), P(f, sx * 0.5, 0.8, -0.2), 0.05, C.timber);       /* back posts */
    });
    g.box(f, 0, 0.12, 0, 0.9, 0.045, 0.045, C.timber);                                        /* stretcher */
    g.box(f, 0, 0.56, -0.175, 1.08, 0.06, 0.035, C.wood, C.woodLight);                        /* back rails */
    g.box(f, 0, 0.73, -0.195, 1.1, 0.07, 0.035, C.wood, C.woodLight);
  };
  /* a lantern head hung from a point: iron cap, ring and frame, glass panes that glow at dusk
   * like the windows do, a flame inside, a finial below */
  K.lanternHead = function (g, f, x, y, z, s) {
    var glass = lin(0x2A2118), ir = C.iron;
    g.box(f, x, y + 0.02 * s, z, 0.012, 0.09 * s, 0.012, ir);                               /* hook */
    g.cyl(f, x, y - 0.1 * s, z, 0.13 * s, 0.025 * s, 0.11 * s, 4, ir, ir);                 /* cap */
    g.cyl(f, x, y - 0.13 * s, z, 0.13 * s, 0.13 * s, 0.03 * s, 4, ir, ir);                 /* ring */
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { g.box(f, x + q[0] * 0.065 * s, y - 0.36 * s, z + q[1] * 0.065 * s, 0.022 * s, 0.24 * s, 0.022 * s, ir, ir); });
    g.box(f, x, y - 0.35 * s, z, 0.12 * s, 0.21 * s, 0.12 * s, glass, glass);              /* glass */
    g.box(f, x, y - 0.3 * s, z, 0.05 * s, 0.07 * s, 0.05 * s, C.fire, C.fireTop);          /* flame */
    g.cyl(f, x, y - 0.4 * s, z, 0.1 * s, 0.1 * s, 0.035 * s, 4, ir, ir);                   /* base */
    g.cyl(f, x, y - 0.46 * s, z, 0.0, 0.035 * s, 0.06 * s, 4, ir, ir);                     /* finial */
  };
  K.lanternPost = function (g, f, h) {
    h = h || 1.9;
    var lp = P(f, 0.36, 0, 0); addLight(lp[0], lp[2], 3.2, 1.0);
    g.box(f, 0, -0.04, 0, 0.3, 0.14, 0.3, C.stoneDark, C.stoneTop);                         /* stepped footing */
    g.box(f, 0, 0.1, 0, 0.22, 0.1, 0.22, C.stone, C.stoneTop);
    g.cyl(f, 0, 0.2, 0, 0.065, 0.05, h - 0.2, 8, C.timber, C.timberTop);                   /* tapered post */
    g.cyl(f, 0, 0.32, 0, 0.072, 0.072, 0.05, 8, C.iron, C.iron);
    g.cyl(f, 0, h - 0.18, 0, 0.06, 0.06, 0.05, 8, C.iron, C.iron);
    g.box(f, 0.2, h - 0.08, 0, 0.46, 0.06, 0.06, C.timber, C.timberTop);                   /* arm */
    g.beam(P(f, 0.03, h - 0.36, 0), P(f, 0.26, h - 0.1, 0), 0.04, C.timber);              /* brace */
    g.cyl(f, 0, h, 0, 0.065, 0.0, 0.09, 8, C.timber, C.timber);                            /* post cap */
    K.lanternHead(g, f, 0.36, h - 0.1, 0, 1.15);
  };
  K.wallLantern = function (g, f) {           /* f on the wall face, at lamp height */
    var lp = P(f, 0, 0, 0.5); addLight(lp[0], lp[2], 2.2, 0.8);
    g.box(f, 0, -0.06, 0.005, 0.12, 0.16, 0.02, C.iron, C.iron);                          /* wall plate */
    g.box(f, 0, 0.0, 0.16, 0.035, 0.035, 0.32, C.iron, C.iron);                           /* arm */
    g.beam(P(f, 0, -0.13, 0.02), P(f, 0, -0.005, 0.22), 0.025, C.iron);                    /* scroll brace */
    K.lanternHead(g, f, 0, 0, 0.3, 0.85);
  };
  K.torch = function (g, f, h) {
    h = h || 1.6;
    addLight(f.x, f.z, 2.6, 0.9);
    g.box(f, 0, -0.03, 0, 0.18, 0.1, 0.18, C.stoneDark, C.stoneTop);
    g.cyl(f, 0, 0.05, 0, 0.055, 0.042, h - 0.05, 7, C.timber, C.timberTop);
    g.cyl(f, 0, h - 0.04, 0, 0.05, 0.05, 0.05, 7, C.iron, C.iron);
    /* the iron cresset: four bars flaring from a collar to a ring, the fire in the cage */
    for (var i = 0; i < 4; i++) { var a = i / 4 * 6.28 + 0.4; g.beam(P(f, Math.cos(a) * 0.04, h, Math.sin(a) * 0.04), P(f, Math.cos(a) * 0.12, h + 0.22, Math.sin(a) * 0.12), 0.018, C.iron); }
    g.cyl(f, 0, h + 0.21, 0, 0.125, 0.125, 0.025, 8, C.iron, C.iron, true);
    g.cyl(f, 0, h + 0.03, 0, 0.07, 0.1, 0.06, 8, lin(0x2A221C), lin(0x2A221C));
    g.blob(f, 0, h + 0.2, 0, 0.09, 0.15, 0.09, C.fire, 0.2);
    g.blob(f, 0.01, h + 0.17, 0, 0.05, 0.08, 0.05, C.fireTop, 0.1);
  };
  K.ivy = function (g, f, w, h, r) {          /* f at the wall foot, +z out of the wall */
    /* ivy grows from a few woody stems at the foot, fanning up the wall; each leaf is a small flat
     * five-point leaf pressed against the stone, so the climber hugs the wall instead of floating */
    var cols = [C.leaf, C.leafDark, C.hedge, shade(C.leafDark, 0.9)], i, k;
    var stems = 2 + Math.floor(r() * 2), tips = [];
    for (k = 0; k < stems; k++) {
      var x0 = (r() - 0.5) * w * 0.3, x = x0, y = 0, segs = 6;
      for (i = 0; i < segs; i++) {
        var nx = x + (r() - 0.5) * w * 0.35, ny = y + h / segs * (0.8 + r() * 0.4);
        nx = Math.max(-w / 2, Math.min(w / 2, nx)); if (ny > h) ny = h;
        g.beam(P(f, x, y, 0.025), P(f, nx, ny, 0.025), 0.03 * (1 - i / segs * 0.6), C.bark);
        tips.push([x, y, nx, ny]); x = nx; y = ny;
      }
    }
    var n = Math.round(w * h * 22);
    for (i = 0; i < n; i++) {
      var sg = tips[Math.floor(r() * tips.length)], t = r(), lx = sg[0] + (sg[2] - sg[0]) * t + (r() - 0.5) * 0.28, ly = sg[1] + (sg[3] - sg[1]) * t + (r() - 0.5) * 0.18;
      if (ly < 0.02 || ly > h || Math.abs(lx) > w / 2) continue;
      var s = 0.06 + r() * 0.05, a = r() * 6.28, zz = 0.03 + r() * 0.025, col = pick(cols, r), pts = [];
      for (var q = 0; q < 5; q++) { var aa = a + q / 5 * 6.28, rr = s * (q % 2 ? 0.7 : 1); pts.push(P(f, lx + Math.cos(aa) * rr, ly + Math.sin(aa) * rr, zz)); }
      var c0 = P(f, lx, ly, zz + 0.012);
      for (q = 0; q < 5; q++) g.tri(c0, pts[q], pts[(q + 1) % 5], shade(col, 0.9 + 0.2 * ((q + i) % 3) / 2));
    }
    if (r() < 0.45) { var bc = pick(C.bloom, r); for (i = 0; i < 5; i++) { var sg2 = tips[Math.floor(r() * tips.length)]; g.blob(f, sg2[2], sg2[3] * (0.6 + r() * 0.3), 0.06, 0.04, 0.04, 0.02, bc, 0.15); } }
  };
  /* A DOOR HOOD: a little pent roof over the front door on two shaped brackets, covered like the
   * house's own roof. f on the wall face at the door's centre, at the floor; +z out. */
  K.doorHood = function (g, f, hw, y, roofCol) {
    var col = roofCol || C.wood;
    [-1, 1].forEach(function (sd) {
      g.beam(P(f, sd * (hw - 0.08), y - 0.34, 0.03), P(f, sd * (hw - 0.08), y - 0.02, 0.4), 0.07, C.timber);    /* brace */
      g.box(f, sd * (hw - 0.08), y - 0.08, 0.2, 0.07, 0.08, 0.42, C.timber, C.timberTop);                      /* bearer */
    });
    g.slab(P(f, -hw, y + 0.2, 0.0), P(f, hw, y + 0.2, 0.0), P(f, hw, y, 0.5), P(f, -hw, y, 0.5), 0.06, col, shade(col, 1.06));
    g.box(f, 0, y + 0.17, 0.02, hw * 2 + 0.06, 0.07, 0.06, C.timber, C.timberTop);                             /* flashing board */
  };
  /* A TRADE SIGN: a wrought bracket from the wall, a board hung from it on two short chains, the
   * trade's emblem raised on both faces. f on the wall face at bracket height, +z out. */
  K.tradeSign = function (g, f, emblem) {
    var out = 0.62, bw = 0.46, bh = 0.34, cy = -0.3;
    g.box(f, 0, -0.02, out / 2, 0.035, 0.04, out, C.iron, C.ironTop);                                  /* the arm */
    g.beam(P(f, 0, -0.26, 0.02), P(f, 0, -0.03, out * 0.6), 0.03, C.iron);                            /* its brace */
    g.box(f, 0, -0.06, 0.02, 0.08, 0.3, 0.04, C.iron, C.iron);                                         /* wall plate */
    [-1, 1].forEach(function (sd) { g.beam(P(f, 0, -0.02, out / 2 + sd * bw * 0.4), P(f, 0, cy + bh / 2, out / 2 + sd * bw * 0.4), 0.012, C.iron); });
    var bf = F(P(f, 0, 0, out / 2)[0], f.y, P(f, 0, 0, out / 2)[2], f.yaw + Math.PI / 2);               /* the board's own frame: faces along the street */
    g.box(bf, 0, cy - bh / 2, 0, bw, bh, 0.045, lin(0x6E5236), C.wood);
    g.box(bf, 0, cy + bh / 2 - 0.01, 0, bw + 0.04, 0.03, 0.06, C.timber, C.timberTop);
    [-1, 1].forEach(function (sd) {
      var z = sd * 0.03, e = F(P(bf, 0, 0, z)[0], f.y, P(bf, 0, 0, z)[2], bf.yaw);
      if (emblem === 'bread') { g.blob(e, 0, cy, 0, 0.13, 0.07, 0.02, C.bread, 0.1); g.box(e, -0.04, cy + 0.035, 0, 0.02, 0.03, 0.03, shade(C.bread, 0.7)); g.box(e, 0.04, cy + 0.035, 0, 0.02, 0.03, 0.03, shade(C.bread, 0.7)); }
      else if (emblem === 'anvil') { g.box(e, 0, cy - 0.08, 0, 0.08, 0.06, 0.025, C.iron, C.ironTop); g.box(e, 0, cy - 0.02, 0, 0.2, 0.06, 0.025, C.iron, C.ironTop); g.box(e, 0.12, cy - 0.005, 0, 0.06, 0.03, 0.025, C.iron, C.ironTop); }
      else if (emblem === 'tankard') { g.cyl(e, -0.02, cy - 0.1, 0, 0.06, 0.055, 0.17, 7, lin(0x9A7A4A), lin(0xF2EEE2)); g.box(e, 0.07, cy - 0.06, 0, 0.03, 0.1, 0.025, lin(0x7A5A35)); }
      else if (emblem === 'fish') { K.fish(g, F(e.x, e.y + cy - 0.02, e.z, e.yaw + Math.PI / 2), 1.1, function () { return 0.3; }); }
      else if (emblem === 'axe') { g.beam(P(e, -0.1, cy - 0.1, 0), P(e, 0.1, cy + 0.1, 0), 0.025, C.wood); g.box(e, 0.07, cy + 0.03, 0, 0.08, 0.09, 0.02, C.iron, C.ironTop); }
      else if (emblem === 'sheaf') { for (var i = -2; i <= 2; i++) g.beam(P(e, i * 0.012, cy - 0.12, 0), P(e, i * 0.035, cy + 0.1, 0), 0.016, C.straw); g.box(e, 0, cy - 0.03, 0, 0.08, 0.025, 0.03, C.rope); }
      else { g.box(e, 0, cy - 0.06, 0, 0.18, 0.12, 0.025, C.wood, C.woodLight); }
    });
  };
  K.woodStore = function (g, f, len, r) {     /* f at the wall foot */
    /* the logs run out from the wall, cut ends showing: drawn in a frame turned a quarter */
    var rows = 4, i, j, f2 = F(f.x, f.y, f.z, f.yaw + Math.PI / 2);
    for (j = 0; j < rows; j++) for (i = 0; i < Math.round(len / 0.22); i++) {
      g.log(f2, -0.32, 0.12 + j * 0.2, -len / 2 + 0.11 + i * 0.22, 0.1, 0.62 + 0.08 * r(), C.bark, C.cut);
    }
    [-1, 1].forEach(function (sd) { var pf = partOn(f, sd * (len / 2 + 0.06), 0.78); g.box(pf, 0, 0, 0, 0.08, 1.2 + (f.y - pf.y), 0.08, C.timber, C.timberTop); });   /* front posts */
    g.box(f, 0, 1.12, 0.78, len + 0.24, 0.08, 0.08, C.timber, C.timberTop);                                  /* front beam */
    g.box(f, 0, 1.5, 0.05, len + 0.24, 0.06, 0.06, C.timber, C.timberTop);                                   /* wall plate */
    /* the roof: boards laid down the slope from the wall to past the front beam, each lapping the next */
    var nb = Math.max(3, Math.round((len + 0.3) / 0.26));
    for (var bi = 0; bi < nb; bi++) {
      var x0 = -len / 2 - 0.15 + bi * (len + 0.3) / nb, x1 = x0 + (len + 0.3) / nb + 0.015, lift = (bi % 2) * 0.012;
      g.slab(P(f, x0, 1.56 + lift, 0.0), P(f, x1, 1.56 + lift, 0.0), P(f, x1, 1.13 + lift, 0.98), P(f, x0, 1.13 + lift, 0.98), 0.03, bi % 2 ? C.plank : shade(C.plank, 0.9), bi % 2 ? C.woodLight : shade(C.woodLight, 0.92));
    }
  };
  K.barrel = function (g, f, x, z, s, open) {
    s = s || 1;
    if (x || z) { f = partOn(f, x, z); x = 0; z = 0; }
    /* bulging staves in two tones, two iron hoops; a planked head, or an open top showing the
     * inside wall and the water standing a hand below the rim */
    var n = 10, rows = [[0, 0.235], [0.16, 0.262], [0.32, 0.272], [0.48, 0.262], [0.64, 0.235]], i, k;
    for (i = 0; i < n; i++) {
      var a0 = i / n * Math.PI * 2, a1 = (i + 1) / n * Math.PI * 2, col = i % 2 ? C.wood : shade(C.wood, 0.88);
      for (k = 0; k < rows.length - 1; k++) {
        var r0 = rows[k][1] * s, r1 = rows[k + 1][1] * s, y0 = rows[k][0] * s, y1 = rows[k + 1][0] * s;
        var A = P(f, x + Math.cos(a1) * r0, y0, z + Math.sin(a1) * r0), B = P(f, x + Math.cos(a0) * r0, y0, z + Math.sin(a0) * r0),
            Cq = P(f, x + Math.cos(a0) * r1, y1, z + Math.sin(a0) * r1), D = P(f, x + Math.cos(a1) * r1, y1, z + Math.sin(a1) * r1), ax = P(f, x, (y0 + y1) / 2, z);
        var ox = (A[0] + Cq[0]) / 2 - ax[0], oz = (A[2] + Cq[2]) / 2 - ax[2];
        g.triTo(A, B, Cq, col, ox, 0, oz); g.triTo(A, Cq, D, col, ox, 0, oz);
        if (open && k >= 2) { var ic = shade(col, 0.55); g.triTo(A, B, Cq, ic, -ox, 0, -oz); g.triTo(A, Cq, D, ic, -ox, 0, -oz); }
      }
    }
    [0.1, 0.54].forEach(function (y) { g.cyl(f, x, y * s, z, 0.266 * s, 0.266 * s, 0.045 * s, n, C.iron, C.iron, true); });
    if (open) {
      g.cyl(f, x, 0.635 * s, z, 0.236 * s, 0.236 * s, 0.012, n, C.woodLight, C.woodLight, true);            /* the rim's end grain */
      g.cyl(f, x, 0.53 * s, z, 0.25 * s, 0.25 * s, 0.006, n, C.water, C.water);                             /* water, below the rim */
    } else {
      g.cyl(f, x, 0.6 * s, z, 0.215 * s, 0.215 * s, 0.03 * s, n, C.plank, C.woodLight);
      g.box(F(P(f, x, 0, z)[0], f.y, P(f, x, 0, z)[2], f.yaw + 0.4), 0, 0.632 * s, 0, 0.36 * s, 0.012, 0.02, C.timber);
    }
  };
  K.rainBarrel = function (g, f) {           /* f at the wall foot, +z out of the wall */
    var bf = partOn(f, 0, 0.34);
    K.barrel(g, bf, 0, 0, 1.05, true);
    /* a wooden downpipe from the eaves, bending out over the barrel */
    var top = f.y + 1.85, bend = f.y + 0.95;
    g.box(f, 0, 0.95, 0.07, 0.1, 0.9, 0.1, C.wood, C.woodLight);
    g.box(f, 0, 1.6, 0.03, 0.14, 0.04, 0.12, C.timber);                                       /* clamp */
    g.beam(P(f, 0, 0.98, 0.07), [bf.x, bf.y + 0.8, bf.z], 0.09, C.wood);
    g.box(bf, 0, 0.75, 0, 0.1, 0.06, 0.1, C.timber);                                          /* spout mouth */
  };
  K.crate = function (g, f, x, z, s, yaw) {
    var ff = F(P(f, x, 0, z)[0], f.y, P(f, x, 0, z)[2], f.yaw + (yaw || 0)), h = s, w = s, post = s * 0.085, i;
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { g.box(ff, q[0] * (w / 2 - post / 2), 0, q[1] * (w / 2 - post / 2), post, h, post, C.timber, C.timberTop); });
    for (i = 0; i < 3; i++) {
      var y0 = 0.02 + i * (h - 0.04) / 3, bh = (h - 0.04) / 3 - 0.018, c = i % 2 ? C.plank : shade(C.plank, 0.93);
      g.box(ff, 0, y0, w / 2 - 0.012, w - 2 * post, bh, 0.022, c, c);
      g.box(ff, 0, y0, -w / 2 + 0.012, w - 2 * post, bh, 0.022, c, c);
      g.box(ff, w / 2 - 0.012, y0, 0, 0.022, bh, w - 2 * post, c, c);
      g.box(ff, -w / 2 + 0.012, y0, 0, 0.022, bh, w - 2 * post, c, c);
      g.box(ff, 0, h - 0.025, -w / 2 + post + (i + 0.5) * (w - 2 * post) / 3, w - 0.02, 0.025, (w - 2 * post) / 3 - 0.012, C.plank, C.woodLight);
    }
  };
  K.sacks = function (g, f, n, r) {
    /* grain sacks: plump bodies, tied necks, a tuft of cloth above the tie; one lies on top */
    var stand = Math.min(n, 3), i;
    for (i = 0; i < stand; i++) {
      var sf = partOn(f, (i - (stand - 1) / 2) * 0.34 + (r() - 0.5) * 0.05, (r() - 0.5) * 0.08, (r() - 0.5) * 0.6), col = r() < 0.5 ? C.sack : C.sackDark;
      g.blob(sf, 0, 0.21, 0, 0.16, 0.22, 0.13, col, 0.06);
      g.cyl(sf, 0, 0.38, 0, 0.09, 0.05, 0.06, 7, col, col, true);
      g.cyl(sf, 0, 0.43, 0, 0.055, 0.055, 0.025, 7, lin(0x6B5A3E), lin(0x6B5A3E));       /* the tie */
      g.cyl(sf, 0, 0.455, 0, 0.05, 0.085, 0.07, 7, shade(col, 1.05), shade(col, 1.1));      /* the tuft */
    }
    if (n > 3) {
      var lf = partOn(f, 0.05, 0.02, 0.15 + (r() - 0.5) * 0.4), lc = r() < 0.5 ? C.sack : C.sackDark;
      g.blob(lf, 0, 0.47, 0, 0.26, 0.11, 0.15, lc, 0.06);
      g.cyl(F(P(lf, 0.27, 0, 0)[0], lf.y, P(lf, 0.27, 0, 0)[2], lf.yaw), 0, 0.42, 0, 0.06, 0.06, 0.09, 7, lc, shade(lc, 1.1));
    }
  };
  K.cart = function (g, f, load, r, bare) {
    g.box(f, 0, 0.35, 0, 1.0, 0.12, 0.62, C.plank, C.wood);
    g.box(f, 0, 0.47, 0.3, 1.0, 0.22, 0.04, C.wood);
    g.box(f, 0, 0.47, -0.3, 1.0, 0.22, 0.04, C.wood);
    g.box(f, -0.48, 0.47, 0, 0.04, 0.22, 0.62, C.wood);
    if (!bare) [[-0.1, 0.37], [-0.1, -0.37]].forEach(function (w) { var c = P(f, w[0], 0.3, w[1]); K.wheel(g, F(c[0], c[1], c[2], f.yaw), 0.3, 8); });
    g.box(f, -0.1, 0.26, 0, 0.07, 0.07, 0.86, C.timber);          /* the axle */
    if (!bare) {
      g.beam(P(f, 0.5, 0.42, 0.18), P(f, 1.3, 0.12, 0.18), 0.05, C.timber);
      g.beam(P(f, 0.5, 0.42, -0.18), P(f, 1.3, 0.12, -0.18), 0.05, C.timber);
    }
    K.cartLoad(g, f, load, r);
  };
  /* A HANDCART: a small box bed on one axle, two little wheels, long handles out front resting on
   * a prop; f at the ground under the axle, handles toward +x */
  K.handcart = function (g, f, load, r) {
    var y = 0.34;
    g.box(f, 0, y, 0, 0.72, 0.06, 0.48, C.plank, C.wood);
    [[0, 0.23, 0.72, 0.04], [0, -0.23, 0.72, 0.04]].forEach(function (q) { g.box(f, q[0], y + 0.06, q[1], q[2], 0.16, q[3], C.wood, C.woodLight); });
    g.box(f, -0.34, y + 0.06, 0, 0.04, 0.16, 0.48, C.wood, C.woodLight);
    g.box(f, 0.34, y + 0.06, 0, 0.04, 0.1, 0.48, C.wood, C.woodLight);
    [-1, 1].forEach(function (sd) {
      var c = P(f, -0.05, 0.22, sd * 0.3); K.wheel(g, F(c[0], c[1], c[2], f.yaw), 0.22, 6);
      g.beam(P(f, -0.3, y + 0.02, sd * 0.2), P(f, 1.15, 0.1, sd * 0.2), 0.04, C.timber);           /* the handles, run down to rest */
    });
    g.box(f, -0.05, 0.18, 0, 0.05, 0.05, 0.66, C.timber);
    g.box(f, 0.95, 0, 0, 0.05, 0.16, 0.42, C.timber, C.timberTop);                                    /* the rest the handles lie on */
    var lf = F(P(f, 0, 0, 0)[0], f.y + y + 0.05, P(f, 0, 0, 0)[2], f.yaw);
    if (load === 'sacks') K.sacks(g, lf, 2, r);
    else if (load === 'veg') { K.basket(g, lf, -0.15, 0, 0, 0.15, pick([lin(0xC0582E), lin(0x6F9A47), lin(0xD8C27A)], r), r); K.basket(g, lf, 0.17, 0, 0.02, 0.14, lin(0x9E2E25), r); }
    else if (load === 'wood') for (var i = 0; i < 5; i++) g.log(lf, 0, 0.08 + (i > 2 ? 0.12 : 0), -0.14 + (i % 3) * 0.14, 0.06, 0.66, C.bark, C.cut);
  };
  /* A WAGON: a long bed on four wheels (the rear pair taller), side boards on stakes, a tongue
   * lying forward on the ground; f at the ground under the bed's middle, tongue toward +x */
  K.wagon = function (g, f, load, r) {
    var y = 0.62;
    g.box(f, 0, y, 0, 2.0, 0.07, 0.92, C.plank, C.wood);
    [-1, 1].forEach(function (sd) {
      g.box(f, 0, y + 0.07, sd * 0.45, 2.0, 0.24, 0.04, C.wood, C.woodLight);
      for (var k = -2; k <= 2; k++) g.box(f, k * 0.46, y - 0.02, sd * 0.48, 0.05, 0.36, 0.05, C.timber, C.timberTop);
    });
    g.box(f, -0.98, y + 0.07, 0, 0.04, 0.24, 0.92, C.wood, C.woodLight);
    [[0.62, 0.3, 0.56], [-0.6, 0.38, 0.6]].forEach(function (a) {
      [-1, 1].forEach(function (sd) { var c = P(f, a[0], a[1], sd * a[2]); K.wheel(g, F(c[0], c[1], c[2], f.yaw), a[1], 8); });
      g.box(f, a[0], a[1] - 0.04, 0, 0.08, 0.08, a[2] * 2 + 0.06, C.timber);
    });
    g.beam(P(f, 0.66, 0.3, 0), P(f, 2.1, 0.05, 0), 0.07, C.timber);                                     /* the tongue */
    g.box(f, 2.06, 0.02, 0, 0.06, 0.06, 0.5, C.timber);                                                 /* its crossbar */
    var lf = F(P(f, 0, 0, 0)[0], f.y + y + 0.07, P(f, 0, 0, 0)[2], f.yaw);
    if (load === 'barrels') { K.barrel(g, lf, -0.55, -0.2, 0.75); K.barrel(g, lf, -0.55, 0.2, 0.75); K.barrel(g, lf, -0.05, 0, 0.75); K.crate(g, lf, 0.55, 0.1, 0.42, 0.2); }
    else if (load === 'crates') { K.crate(g, lf, -0.5, -0.18, 0.45, 0.1); K.crate(g, lf, -0.5, 0.22, 0.42, -0.1); K.crate(g, lf, 0.05, 0, 0.5, 0.05); K.sacks(g, F(P(lf, 0.6, 0, 0)[0], lf.y, P(lf, 0.6, 0, 0)[2], lf.yaw), 2, r); }
    else { g.blob(lf, 0, 0.16, 0, 0.92, 0.26, 0.4, shade(C.straw, 0.92), 0.14); for (var h = 0; h < 9; h++) g.blob(lf, -0.7 + (h % 5) * 0.35, 0.34 + r() * 0.05, (h < 5 ? -0.12 : 0.14), 0.2, 0.11, 0.15, shade(C.straw, 0.95 + r() * 0.15), 0.3); }
  };
  /* A SIGNPOST at a crossroads: a stout post, a cap, and an arm pointing down each road */
  K.signpost = function (g, f, dirs) {
    g.box(f, 0, -0.15, 0, 0.11, 1.95, 0.11, C.timber, C.timberTop);
    g.box(f, 0, 1.8, 0, 0.16, 0.05, 0.16, C.timber, C.timberTop);
    dirs.forEach(function (yaw, i) {
      var y = 1.62 - i * 0.2, d = F(f.x, f.y, f.z, yaw), col = shade(C.woodLight, 0.9 + 0.08 * (i % 2));
      g.box(d, 0, y - 0.07, 0.36, 0.035, 0.14, 0.56, col, col);
      g.tri(P(d, 0.02, y - 0.07, 0.64), P(d, 0.02, y + 0.07, 0.64), P(d, 0.02, y, 0.72), col);
      g.tri(P(d, -0.02, y + 0.07, 0.64), P(d, -0.02, y - 0.07, 0.64), P(d, -0.02, y, 0.72), col);
      g.box(d, 0, y - 0.015, 0.38, 0.04, 0.03, 0.34, shade(col, 0.6));                          /* the carved name, dark in the grain */
    });
  };
  /* A SCARECROW: a post and a cross-arm, a stuffed sack body in an old coat whose tails flap in
   * the wind, a sack head under a battered straw hat, straw poking from the sleeves */
  K.scarecrow = function (g, f, r) {
    var coat = pick([lin(0x5E5A48), lin(0x6A4A3A), lin(0x4E5A62)], r), sack = lin(0xC2A878);
    g.box(f, 0, -0.2, 0, 0.07, 1.95, 0.07, C.timber, C.timberTop);
    g.box(f, 0, 1.28, 0, 1.05, 0.06, 0.06, C.timber, C.timberTop);
    g.blob(f, 0, 1.0, 0, 0.2, 0.3, 0.14, coat, 0.15);
    g.clothCard(P(f, -0.19, 0.95, 0.02), P(f, 0.19, 0.95, 0.02), P(f, 0.22, 0.6, 0.06), P(f, -0.2, 0.62, 0.06), shade(coat, 0.9), 0.06);
    [-1, 1].forEach(function (sd) {
      g.beam(P(f, sd * 0.12, 1.26, 0), P(f, sd * 0.5, 1.24, 0), 0.11, coat);
      for (var i = 0; i < 4; i++) g.beam(P(f, sd * 0.5, 1.24, 0), P(f, sd * (0.58 + r() * 0.06), 1.1 + r() * 0.12, (r() - 0.5) * 0.1), 0.014, C.straw);
    });
    g.blob(f, 0, 1.47, 0, 0.13, 0.14, 0.12, sack, 0.1);
    g.box(f, -0.04, 1.49, 0.11, 0.025, 0.025, 0.02, lin(0x2A2420)); g.box(f, 0.04, 1.49, 0.11, 0.025, 0.025, 0.02, lin(0x2A2420));
    g.cyl(f, 0, 1.56, 0, 0.24, 0.22, 0.025, 8, lin(0xB8944E), lin(0xC9A55A));
    g.cyl(f, 0, 1.58, 0, 0.12, 0.1, 0.1, 7, lin(0xB8944E), lin(0xC9A55A));
  };
  /* A HAYSTACK: a tall rounded stack on a stone-and-pole base, roped down, a pole through the top */
  K.haystack = function (g, f, r) {
    var s = 0.85 + r() * 0.25;
    g.cyl(f, 0, -0.05, 0, 0.82 * s, 0.86 * s, 0.6 * s, 10, shade(C.straw, 0.86), C.straw);
    g.cyl(f, 0, 0.55 * s, 0, 0.86 * s, 0.62 * s, 0.55 * s, 10, shade(C.straw, 0.95), C.straw);
    g.cyl(f, 0, 1.1 * s, 0, 0.62 * s, 0.05, 0.6 * s, 10, C.straw, shade(C.straw, 1.08));
    g.box(f, 0, 1.4 * s, 0, 0.05, 0.6, 0.05, C.timber, C.timberTop);
    [0.4, 0.95].forEach(function (y) { g.cyl(f, 0, y * s, 0, (y < 0.5 ? 0.865 : 0.76) * s, (y < 0.5 ? 0.865 : 0.76) * s, 0.03, 10, C.rope, C.rope, true); });
  };
  /* STOOKS: wheat sheaves stood up in little tents to dry, each tied at the waist */
  K.stooks = function (g, f, n, r) {
    for (var k = 0; k < n; k++) {
      var sx = (k - (n - 1) / 2) * 0.75 + (r() - 0.5) * 0.1;
      for (var i = 0; i < 4; i++) {
        var a = i / 4 * 6.283 + r() * 0.3, foot = P(f, sx + Math.cos(a) * 0.18, 0, Math.sin(a) * 0.18), top = P(f, sx + Math.cos(a) * 0.04, 0.62, Math.sin(a) * 0.04);
        g.beam(foot, top, 0.11, shade(C.straw, 0.9 + r() * 0.15));
        g.blob(F(top[0], top[1] - 0.02, top[2], a), 0, 0, 0, 0.07, 0.09, 0.07, shade(C.straw, 1.08), 0.3);
      }
      g.cyl(f, sx, 0.34, 0, 0.12, 0.12, 0.03, 6, C.rope, C.rope, true);
    }
  };
  /* a fern: fronds arching out from one crown, in the sway layer */
  function fern(g, x, z, y, s, col, r) {
    g.swayBase = y;
    var n = 6 + Math.floor(r() * 3);
    for (var i = 0; i < n; i++) {
      var a = i / n * 6.283 + r() * 0.4, L = (0.4 + r() * 0.2) * s, c = Math.cos(a), sn = Math.sin(a);
      var mid = [x + c * L * 0.5, y + 0.28 * s, z + sn * L * 0.5], tip = [x + c * L, y + 0.12 * s, z + sn * L], w = 0.07 * s;
      g.card([x - sn * 0.01, y, z + c * 0.01], [x + sn * 0.01, y, z - c * 0.01], [mid[0] + sn * w, mid[1], mid[2] - c * w], [mid[0] - sn * w, mid[1], mid[2] + c * w], shade(col, 0.9));
      g.card([mid[0] - sn * w, mid[1], mid[2] + c * w], [mid[0] + sn * w, mid[1], mid[2] - c * w], tip, tip, col);
    }
    g.swayBase = undefined;
  }
  /* what a cart carries, laid in its bed */
  K.cartLoad = function (g, f, load, r) {
    if (load === 'hay') {
      /* a loose heap of hay: a mounded bed, tufts on top, stray stalks sticking out */
      g.blob(f, -0.02, 0.62, 0, 0.5, 0.2, 0.31, shade(C.straw, 0.9), 0.12);
      for (var h = 0; h < 7; h++) g.blob(f, -0.34 + (h % 4) * 0.22 + (r() - 0.5) * 0.08, 0.74 + r() * 0.05, (h < 4 ? -0.1 : 0.1) + (r() - 0.5) * 0.08, 0.16, 0.1, 0.13, shade(C.straw, 0.95 + r() * 0.15), 0.3);
      for (var w = 0; w < 14; w++) { var wx = (r() - 0.5) * 0.85, wz = (r() - 0.5) * 0.5, wy = 0.66 + 0.12 * (1 - Math.abs(wx) * 1.6); g.beam(P(f, wx, wy, wz), P(f, wx + (r() - 0.5) * 0.3, wy + 0.04 + r() * 0.1, wz + (r() - 0.5) * 0.25), 0.012, shade(C.straw, 1.1)); }
    }
    else if (load === 'sacks') K.sacks(g, F(P(f, -0.05, 0.38, 0)[0], f.y + 0.38, P(f, -0.05, 0.38, 0)[2], f.yaw), 3, r);
    else if (load === 'logs') for (var j = 0; j < 4; j++) g.log(f, -0.02, 0.52 + (j > 2 ? 0.18 : 0), -0.2 + (j % 3) * 0.2, 0.09, 1.1, C.bark, C.cut);
    else if (load === 'ore') {
      /* broken ore heaped in the bed: a bed of grit, then lumps of every size, a few rust-veined */
      g.blob(f, -0.02, 0.5, 0, 0.42, 0.1, 0.25, shade(C.ore, 0.75), 0.15);
      for (var o = 0; o < 18; o++) {
        var ox = (r() - 0.5) * 0.78, oz = (r() - 0.5) * 0.42, hh = 0.16 * (1 - Math.pow(ox / 0.45, 2)) * (1 - Math.pow(oz / 0.27, 2)), rr = 0.06 + r() * 0.05;
        g.blob(f, ox, 0.5 + Math.max(0, hh), oz, rr * 1.2, rr * 0.8, rr, r() < 0.25 ? lin(0x7A5A44) : shade(C.ore, 0.8 + r() * 0.35), 0.35);
      }
    }
    else if (load === 'bread') for (var k = 0; k < 6; k++) g.blob(f, -0.3 + (k % 3) * 0.28, 0.55, -0.12 + Math.floor(k / 3) * 0.24, 0.12, 0.07, 0.09, C.bread, 0);
  };
  /* a spoked wheel in the frame's x-y plane (axle along local z), centred on f */
  K.wheel = function (g, f, rad, spokes) {
    var i, n = 10, TAU = Math.PI * 2;
    for (i = 0; i < n; i++) {
      var a0 = i / n * TAU, a1 = (i + 1) / n * TAU;
      g.beam(P(f, Math.cos(a0) * rad, Math.sin(a0) * rad, 0), P(f, Math.cos(a1) * rad, Math.sin(a1) * rad, 0), 0.075, C.wood);
      g.beam(P(f, Math.cos(a0) * (rad + 0.035), Math.sin(a0) * (rad + 0.035), 0), P(f, Math.cos(a1) * (rad + 0.035), Math.sin(a1) * (rad + 0.035), 0), 0.04, C.iron);
    }
    for (i = 0; i < spokes; i++) { var a = (i + 0.5) / spokes * TAU; g.beam(P(f, 0, 0, 0), P(f, Math.cos(a) * rad, Math.sin(a) * rad, 0), 0.035, C.timber); }
    g.box(f, 0, -0.065, 0, 0.13, 0.13, 0.16, C.timber, C.iron);
  };
  /* a draught horse, nose toward local +x, hooves at y = 0 */
  K.horse = function (g, f, col, cloth, noLegs) {
    var dark = shade(col, 0.62), hoof = lin(0x2E2620), TAU = Math.PI * 2;
    /* legs: thigh, slim cannon and hoof, so they read as legs and not posts */
    if (!noLegs) [[0.34, 0.11, 1], [0.34, -0.11, 1], [-0.36, 0.11, 0], [-0.36, -0.11, 0]].forEach(function (q) {
      g.blob(f, q[0] - (q[2] ? 0 : 0.03), 0.56, q[1], 0.1, 0.16, 0.075, col, 0);
      g.beam(P(f, q[0], 0.5, q[1]), P(f, q[0] + (q[2] ? 0.02 : -0.02), 0.06, q[1]), 0.055, col);
      g.box(f, q[0] + (q[2] ? 0.02 : -0.02), 0, q[1], 0.085, 0.08, 0.085, hoof, hoof);
      g.box(f, q[0] + (q[2] ? 0.02 : -0.02), 0.08, q[1], 0.07, 0.07, 0.07, shade(col, 1.25), shade(col, 1.25));
    });
    g.blob(f, 0, 0.8, 0, 0.56, 0.24, 0.21, col, 0);               /* barrel */
    g.blob(f, -0.38, 0.84, 0, 0.2, 0.2, 0.2, col, 0);             /* rump */
    g.blob(f, 0.36, 0.86, 0, 0.2, 0.22, 0.19, col, 0);            /* chest */
    g.beam(P(f, 0.44, 0.9, 0), P(f, 0.66, 1.22, 0), 0.17, col);   /* neck */
    g.blob(f, 0.8, 1.17, 0, 0.19, 0.085, 0.075, col, 0);          /* head */
    g.box(f, 0.93, 1.07, 0, 0.11, 0.08, 0.11, dark, dark);        /* muzzle */
    g.beam(P(f, 0.4, 1.0, 0), P(f, 0.64, 1.33, 0), 0.055, dark);  /* mane */
    g.box(f, 0.7, 1.27, 0.045, 0.035, 0.09, 0.03, dark); g.box(f, 0.7, 1.27, -0.045, 0.035, 0.09, 0.03, dark);
    if (!noLegs) g.beam(P(f, -0.56, 0.92, 0), P(f, -0.68, 0.5, 0), 0.07, dark); /* tail (the walking horse swings its own) */
    g.box(f, 0.02, 1.02, 0, 0.36, 0.03, 0.46, cloth, cloth);       /* saddle cloth */
    g.beam(P(f, 0.42, 1.1, 0.19), P(f, 0.44, 0.78, 0.22), 0.045, C.timber);   /* collar and hames */
    g.beam(P(f, 0.42, 1.1, -0.19), P(f, 0.44, 0.78, -0.22), 0.045, C.timber);
  };  /* one horse leg hanging from its pivot at the origin (hip or shoulder), hoof at y = -0.66 */
  K.horseLeg = function (g, col, front) {
    var f = F(0, 0, 0, 0), hoof = lin(0x2E2620), lo = front ? 0.02 : -0.02;
    g.blob(f, front ? 0 : -0.03, -0.1, 0, 0.1, 0.16, 0.075, col, 0);
    g.beam(P(f, 0, -0.16, 0), P(f, lo, -0.6, 0), 0.055, col);
    g.box(f, lo, -0.58, 0, 0.07, 0.07, 0.07, shade(col, 1.25), shade(col, 1.25));
    g.box(f, lo, -0.66, 0, 0.085, 0.08, 0.085, hoof, hoof);
  };
  K.horseTail = function (g, col) { var f = F(0, 0, 0, 0); g.beam(P(f, 0, 0, 0), P(f, -0.12, -0.42, 0), 0.07, shade(col, 0.62)); };
  K.hay = function (g, f, x, z) {
    var hf = (x || z) ? partOn(f, x, z) : f, straw = C.straw, top = C.strawTop;
    /* a hay rick: a straight skirt, a full dome, loose wisps, a stake through the crown */
    g.cyl(hf, 0, -0.02, 0, 0.46, 0.44, 0.3, 10, shade(straw, 0.86), straw, true);
    g.leafBall(hf, 0, 0.36, 0, 0.45, 0.34, 0.45, straw, 0.08);
    for (var i = 0; i < 9; i++) { var a = i / 9 * 6.28 + 0.3, rr = 0.44; g.beam(P(hf, Math.cos(a) * rr, 0.3 + (i % 3) * 0.05, Math.sin(a) * rr), P(hf, Math.cos(a) * (rr + 0.08), 0.12 + (i % 2) * 0.06, Math.sin(a) * (rr + 0.08)), 0.02, top); }
    g.beam(P(hf, 0, 0.55, 0), P(hf, 0.02, 0.9, 0.01), 0.035, C.timber);
  };
  K.herbGarden = function (g, f, w, d, r) {
    var i, j;
    /* a raised bed boxed in planks with corner pegs, dark soil, and rows of different crops:
     * round cabbages, leafy herbs that sway, lavender spikes, a row of bean poles */
    g.tag = 3; g.box(f, 0, -0.04, 0, w - 0.06, 0.2, d - 0.06, C.soilDark, C.soil); g.tag = 0;
    [[0, d / 2, w, 0.05], [0, -d / 2, w, 0.05], [w / 2, 0, 0.05, d], [-w / 2, 0, 0.05, d]].forEach(function (q) { g.box(f, q[0], -0.06, q[1], q[2], 0.24, q[3], C.plank, C.woodLight); });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(function (q) { g.box(f, q[0] * w / 2, -0.06, q[1] * d / 2, 0.07, 0.3, 0.07, C.timber, C.timberTop); });
    var rows = Math.max(2, Math.round(d / 0.32)), kinds = ['cabbage', 'herb', 'lavender', 'beans', 'herb'];
    for (i = 0; i < rows; i++) {
      var z = -d / 2 + 0.1 + (i + 0.5) / rows * (d - 0.2), kind = kinds[(i + Math.floor(r() * 5)) % kinds.length], n = Math.max(2, Math.round((w - 0.2) / 0.24));
      for (j = 0; j < n; j++) {
        var x = -w / 2 + 0.12 + (j + 0.5) / n * (w - 0.24);
        if (kind === 'cabbage') { g.blob(f, x, 0.2, z, 0.1, 0.08, 0.1, lin(0x9DBB6A), 0.1); g.blob(f, x, 0.22, z, 0.13, 0.04, 0.13, lin(0x7FA458), 0.2); }
        else if (kind === 'herb') g.leafBall(f, x, 0.24, z, 0.09, 0.08, 0.09, pick([C.leaf, C.leafLight, lin(0x88A85A)], r), 0.2);
        else if (kind === 'lavender') { g.leafBall(f, x, 0.21, z, 0.08, 0.05, 0.08, lin(0x8FA382), 0.2); for (var k = 0; k < 4; k++) { var lx = x + (r() - 0.5) * 0.1, lz = z + (r() - 0.5) * 0.1; g.beam(P(f, lx, 0.22, lz), P(f, lx, 0.36, lz), 0.01, lin(0x7C8F6E)); g.blob(f, lx, 0.38, lz, 0.016, 0.04, 0.016, lin(0x8B78B8), 0); } }
        else { if (j % 2 === 0) { g.beam(P(f, x, 0.15, z), P(f, x + 0.03, 0.75, z), 0.018, C.timber); g.leafBall(f, x, 0.45, z, 0.06, 0.22, 0.06, C.leaf, 0.25); } }
      }
    }
  };
  K.coop = function (g, f, r) {
    /* a hen house on four legs: board walls, a pitched shingle roof with a ridge, a little door
     * with a cleated ramp down to the yard, and a nest box on the side */
    [[-0.38, -0.27], [0.38, -0.27], [-0.38, 0.27], [0.38, 0.27]].forEach(function (q) { var lf = partOn(f, q[0], q[1]); g.box(lf, 0, 0, 0, 0.07, 0.32 + (f.y - lf.y), 0.07, C.timber, C.timberTop); });
    g.box(f, 0, 0.3, 0, 0.92, 0.05, 0.7, C.plank, C.woodLight);
    for (var i = 0; i < 7; i++) {
      var bx = -0.42 + i * 0.14, c = i % 2 ? C.plank : shade(C.plank, 0.9);
      g.box(f, bx, 0.35, 0.33, 0.13, 0.5, 0.03, c, c); g.box(f, bx, 0.35, -0.33, 0.13, 0.5, 0.03, c, c);
    }
    g.box(f, 0.44, 0.35, 0, 0.03, 0.5, 0.66, C.plank, C.plank); g.box(f, -0.44, 0.35, 0, 0.03, 0.5, 0.66, C.plank, C.plank);
    [0.445, -0.445].forEach(function (x) { var s = x > 0 ? 1 : -1; g.triTo(P(f, x, 0.85, -0.35), P(f, x, 1.12, 0), P(f, x, 0.85, 0.35), C.plank, s * Math.cos(f.yaw), 0, -s * Math.sin(f.yaw)); });
    g.slab(P(f, -0.54, 1.14, 0), P(f, 0.54, 1.14, 0), P(f, 0.54, 0.8, 0.48), P(f, -0.54, 0.8, 0.48), 0.035, C.tile, C.tile);
    g.slab(P(f, 0.54, 1.14, 0), P(f, -0.54, 1.14, 0), P(f, -0.54, 0.8, -0.48), P(f, 0.54, 0.8, -0.48), 0.035, C.tileDark, C.tileDark);
    g.box(f, 0, 1.12, 0, 1.12, 0.05, 0.06, C.timber, C.timberTop);
    g.box(f, 0.2, 0.36, 0.35, 0.18, 0.24, 0.02, lin(0x2E241C), lin(0x2E241C));
    var rt = P(f, 0.2, 0.32, 0.36), rb = partOn(f, 0.36, 0.86);
    g.slab([rt[0], rt[1], rt[2]], [rt[0], rt[1], rt[2]], [rb.x, rb.y + 0.03, rb.z], [rb.x, rb.y + 0.03, rb.z], 0.0, C.wood);
    g.beam([rt[0], rt[1] - 0.01, rt[2]], [rb.x, rb.y + 0.02, rb.z], 0.15, C.wood);
    for (var k = 1; k < 4; k++) { var u = k / 4; g.box(F(rt[0] + (rb.x - rt[0]) * u, rt[1] + (rb.y + 0.03 - rt[1]) * u + 0.06, rt[2] + (rb.z - rt[2]) * u, f.yaw), 0, 0, 0, 0.13, 0.02, 0.025, C.timber); }
    g.box(f, -0.54, 0.4, 0, 0.2, 0.26, 0.42, C.plank, C.woodLight);
    var hens = 3 + Math.floor(r() * 2);
    for (var h = 0; h < hens; h++) { var hp = P(f, -0.6 + r() * 1.4, 0, 0.7 + r() * 0.6); if (LIFE.ok) LIFE.spawn.push({ x: hp[0], z: hp[2], cx: P(f, 0, 0, 1.0)[0], cz: P(f, 0, 0, 1.0)[2], seed: r() }); else K.hen(g, F(hp[0], hAt(hp[0], hp[2]) - 0.02, hp[2], r() * 6.28)); }
  };
  K.hen = function (g, f) {
    g.blob(f, 0, 0.13, 0, 0.11, 0.09, 0.14, C.hen, 0);
    g.blob(f, 0, 0.24, 0.1, 0.05, 0.05, 0.05, C.hen, 0);
    g.box(f, 0, 0.28, 0.1, 0.02, 0.04, 0.04, C.henRed);
  };
  K.beehives = function (g, f, n) {
    if (W.hiveSpots) W.hiveSpots.push([f.x, f.y + 0.4, f.z]);
    /* straw skeps coiled in rings, each with its dark little door, on a plank stand */
    var w = n * 0.56;
    [-1, 1].forEach(function (s) { var lf = partOn(f, s * (w / 2 - 0.1), 0); g.box(lf, 0, 0, 0, 0.08, 0.34 + (f.y - lf.y), 0.3, C.timber, C.timberTop); });
    g.box(f, 0, 0.34, 0, w, 0.05, 0.4, C.plank, C.woodLight);
    for (var i = 0; i < n; i++) {
      var x = (i - (n - 1) / 2) * 0.55, rings = [[0.2, 0.0], [0.21, 0.07], [0.205, 0.14], [0.19, 0.21], [0.165, 0.28], [0.13, 0.34], [0.085, 0.39]];
      rings.forEach(function (q, k) { var c = k % 2 ? C.hive : shade(C.hive, 0.86); g.cyl(f, x, 0.39 + q[1], 0, q[0], (rings[k + 1] || [0, 0])[0] || 0.03, 0.07, 10, c, c, k < rings.length - 1); });
      g.box(f, x, 0.39, 0.17, 0.07, 0.05, 0.06, lin(0x2A2018), lin(0x2A2018));
    }
  };
  K.ladder = function (g, f, h) {
    g.beam(P(f, -0.2, 0, 0.55), P(f, -0.2, h, 0.06), 0.06, C.wood);
    g.beam(P(f, 0.2, 0, 0.55), P(f, 0.2, h, 0.06), 0.06, C.wood);
    for (var i = 1; i < 6; i++) { var t = i / 6; g.beam(P(f, -0.2, h * t, 0.55 - 0.49 * t), P(f, 0.2, h * t, 0.55 - 0.49 * t), 0.04, C.plank); }
  };
  K.anvil = function (g, f) {
    /* a smith's anvil on an oak stump: bark round the stump, a cut top, iron feet, a narrow
     * waist, a broad face, the horn tapering out front and the heel square behind */
    g.cyl(f, 0, 0, 0, 0.25, 0.23, 0.42, 9, C.bark, C.cut);
    g.cyl(f, 0, 0.42, 0, 0.22, 0.22, 0.012, 9, C.cut, C.cut);
    var a = F(f.x, f.y + 0.43, f.z, f.yaw), ir = C.iron, it = C.ironTop;
    g.box(a, 0, 0, 0, 0.36, 0.06, 0.2, ir, it);                     /* feet */
    g.box(a, 0, 0.06, 0, 0.22, 0.1, 0.12, ir, it);                  /* waist */
    g.box(a, 0, 0.16, 0, 0.4, 0.09, 0.16, ir, it);                  /* face */
    g.cyl(F(P(a, 0.2, 0, 0)[0], a.y, P(a, 0.2, 0, 0)[2], a.yaw), 0, 0.2, 0, 0.0, 0.0, 0.0, 3, ir, ir);
    g.beam(P(a, 0.2, 0.205, 0), P(a, 0.42, 0.215, 0), 0.07, ir);    /* horn */
    g.beam(P(a, 0.42, 0.215, 0), P(a, 0.5, 0.225, 0), 0.03, ir);
    g.box(a, -0.25, 0.17, 0, 0.1, 0.07, 0.14, ir, it);              /* heel */
    g.beam(P(a, -0.05, 0.27, 0.02), P(a, 0.18, 0.29, 0.06), 0.025, C.timber);   /* a hammer laid on the face */
    g.box(a, 0.19, 0.26, 0.06, 0.07, 0.05, 0.05, ir, it);
  };
  K.forge = function (g, f) {
    addLight(f.x, f.z, 2.0, 0.8);
    /* a stone hearth in coursed blocks, a fire bed of coals glowing at the heart, a hood wall
     * behind, a leather bellows on its frame, and a quenching barrel */
    for (var c = 0; c < 3; c++) for (var i = 0; i < 3; i++) g.box(f, -0.3 + i * 0.3 + (c % 2) * 0.05, c * 0.2, 0, 0.29, 0.19, 0.68, c % 2 ? C.stone : C.stoneDark, C.stoneTop);
    g.box(f, 0, 0.6, 0, 0.94, 0.06, 0.72, C.stoneTop, C.stoneTop);
    g.box(f, 0, 0.66, 0.02, 0.58, 0.03, 0.42, lin(0x2A221C), lin(0x2A221C));
    for (var k = 0; k < 7; k++) g.blob(f, -0.2 + (k % 4) * 0.13, 0.7, -0.1 + Math.floor(k / 4) * 0.2, 0.07, 0.035, 0.06, k % 3 ? C.fire : C.fireTop, 0.2);
    for (var c2 = 0; c2 < 4; c2++) g.box(f, 0, 0.66 + c2 * 0.18, -0.3, 0.94, 0.17, 0.14, c2 % 2 ? C.stone : C.stoneDark, C.stoneTop);
    var bf = partOn(f, -0.72, 0.05, 0);
    g.box(bf, 0, 0, 0, 0.06, 0.45, 0.06, C.timber); g.box(bf, 0, 0.45, 0, 0.36, 0.05, 0.3, C.timber, C.timberTop);
    g.slab(P(bf, -0.16, 0.62, -0.13), P(bf, 0.18, 0.56, -0.05), P(bf, 0.18, 0.56, 0.05), P(bf, -0.16, 0.62, 0.13), 0.12, lin(0x6B4A30), lin(0x7A5638));
    g.beam(P(bf, 0.18, 0.56, 0), P(bf, 0.32, 0.62, 0), 0.03, C.iron);
    K.barrel(g, f, 0.62, 0.2, 0.85, true);
  };
  K.rack = function (g, f, kind, r, col) {
    /* a stout rack: two posts with caps, a top rail and a low rail */
    [-0.62, 0.62].forEach(function (x) { var pf = partOn(f, x, 0); g.box(pf, 0, 0, 0, 0.09, 1.2 + (f.y - pf.y), 0.09, C.timber, C.timberTop); g.cyl(f, x, 1.2, 0, 0.065, 0.03, 0.06, 4, C.timber, C.timber); });
    g.box(f, 0, 1.06, 0, 1.36, 0.08, 0.09, C.timber, C.timberTop);
    g.box(f, 0, 0.3, 0, 1.36, 0.06, 0.08, C.timber, C.timberTop);
    var i, x, ir = C.iron;
    if (kind === 'tools') {
      /* a rake, a spade, a pitchfork, a scythe and an axe, hung head-up from pegs */
      var tools = ['rake', 'spade', 'fork', 'scythe', 'axe'];
      for (i = 0; i < 5; i++) {
        x = -0.5 + i * 0.25; var t = tools[i];
        g.box(f, x, 1.0, 0.07, 0.03, 0.03, 0.08, C.timber);                                  /* peg */
        g.beam(P(f, x, 0.32, 0.1), P(f, x, 1.22, 0.08), 0.03, C.woodLight);                    /* haft */
        if (t === 'rake') { g.box(f, x, 1.22, 0.08, 0.24, 0.03, 0.03, C.wood); for (var k = 0; k < 6; k++) g.box(f, x - 0.1 + k * 0.04, 1.17, 0.08, 0.012, 0.06, 0.012, C.wood); }
        else if (t === 'spade') { g.box(f, x, 1.22, 0.08, 0.15, 0.2, 0.02, ir, C.ironTop); g.box(f, x, 1.4, 0.08, 0.11, 0.025, 0.025, C.wood); }
        else if (t === 'fork') { g.box(f, x, 1.22, 0.08, 0.12, 0.025, 0.025, ir); for (var m = 0; m < 3; m++) g.box(f, x - 0.05 + m * 0.05, 1.24, 0.08, 0.012, 0.16, 0.012, ir); }
        else if (t === 'scythe') g.beam(P(f, x, 1.22, 0.08), P(f, x + 0.24, 1.12, 0.1), 0.02, C.ironTop);
        else { g.box(f, x, 1.2, 0.08, 0.05, 0.05, 0.05, ir); g.slab(P(f, x + 0.02, 1.25, 0.07), P(f, x + 0.12, 1.29, 0.07), P(f, x + 0.12, 1.13, 0.07), P(f, x + 0.02, 1.17, 0.07), 0.02, ir, C.ironTop); }
      }
    } else if (kind === 'spears') {
      for (i = 0; i < 5; i++) { x = -0.48 + i * 0.24; g.beam(P(f, x, 0.02, 0.13), P(f, x + 0.02, 1.55, 0.03), 0.035, C.wood); g.cyl(f, x + 0.02, 1.55, 0.03, 0.035, 0.0, 0.2, 4, C.ironTop, C.ironTop); g.cyl(f, x + 0.02, 1.52, 0.03, 0.03, 0.03, 0.04, 6, ir, ir); }
      /* two round shields leaning on the low rail, painted in the kingdom's colour, iron bosses */
      if (col) for (var s = 0; s < 2; s++) {
        var sx = -0.32 + s * 0.64, sf = partOn(f, sx, 0.2), seg = 12, rad = 0.27, lean = 0.22;
        for (var q = 0; q < seg; q++) {
          var a0 = q / seg * Math.PI * 2, a1 = (q + 1) / seg * Math.PI * 2;
          var c0 = P(sf, 0, rad + 0.02, Math.sin(lean) * rad), e0 = P(sf, Math.cos(a0) * rad, rad + 0.02 + Math.sin(a0) * rad * Math.cos(lean), Math.sin(lean) * (rad - Math.sin(a0) * rad)), e1 = P(sf, Math.cos(a1) * rad, rad + 0.02 + Math.sin(a1) * rad * Math.cos(lean), Math.sin(lean) * (rad - Math.sin(a1) * rad));
          var sc = q % 2 ? col : shade(col, 0.88);
          g.triTo(c0, e0, e1, sc, 0, 0.3, 1); g.triTo(c0, e1, e0, shade(C.wood, 0.8), 0, -0.3, -1);
        }
        for (var q2 = 0; q2 < seg; q2++) { var b0 = q2 / seg * Math.PI * 2, b1 = (q2 + 1) / seg * Math.PI * 2;
          g.beam(P(sf, Math.cos(b0) * rad, rad + 0.02 + Math.sin(b0) * rad * Math.cos(lean), Math.sin(lean) * (rad - Math.sin(b0) * rad) + 0.01), P(sf, Math.cos(b1) * rad, rad + 0.02 + Math.sin(b1) * rad * Math.cos(lean), Math.sin(lean) * (rad - Math.sin(b1) * rad) + 0.01), 0.03, C.timber); }
        g.blob(sf, 0, rad + 0.02, Math.sin(lean) * rad + 0.03, 0.06, 0.06, 0.035, ir, 0);
      }
    } else if (kind === 'nets') {
      /* a fishing net draped over the top rail: a diamond mesh of cord, cork floats along its foot */
      var cord = lin(0x8A7A5C);
      for (i = 0; i <= 10; i++) { x = -0.55 + i * 0.11; g.beam(P(f, x, 1.05, 0.06), P(f, x + 0.11, 0.38, 0.07), 0.008, cord); g.beam(P(f, x + 0.11, 1.05, 0.06), P(f, x, 0.38, 0.07), 0.008, cord); }
      g.beam(P(f, -0.55, 0.38, 0.07), P(f, 0.66, 0.38, 0.07), 0.014, cord);
      for (i = 0; i < 6; i++) g.box(f, -0.48 + i * 0.2, 0.33, 0.07, 0.07, 0.05, 0.04, lin(0xC9A46A), lin(0xD8B880));
    } else if (kind === 'fish') {
      /* fish hung by the gills from hooks on the top rail, tails down */
      for (i = 0; i < 6; i++) {
        x = -0.5 + i * 0.2; var fy = 0.78 + (i % 2) * 0.05, fc = i % 3 ? C.fish : shade(C.fish, 0.85);
        g.beam(P(f, x, 1.06, 0.05), P(f, x, fy + 0.2, 0.05), 0.008, ir);
        g.blob(f, x, fy, 0.05, 0.045, 0.16, 0.025, fc, 0);
        g.tri(P(f, x, fy - 0.14, 0.05), P(f, x - 0.06, fy - 0.24, 0.05), P(f, x + 0.06, fy - 0.24, 0.05), fc); g.tri(P(f, x, fy - 0.14, 0.05), P(f, x + 0.06, fy - 0.24, 0.05), P(f, x - 0.06, fy - 0.24, 0.05), fc);
      }
    }
  };
  K.dummy = function (g, f) {
    /* a training dummy: a post, straw bound into a body with rope, a sack head, arms of wood */
    g.cyl(f, 0, 0, 0, 0.055, 0.045, 1.55, 6, C.timber, C.timberTop);
    g.blob(f, 0, 0.95, 0, 0.21, 0.3, 0.16, C.straw, 0.12);
    [0.8, 1.05].forEach(function (y) { g.cyl(f, 0, y, 0, 0.2, 0.2, 0.035, 9, lin(0x7A6440), lin(0x7A6440), true); });
    g.beam(P(f, -0.45, 1.12, 0), P(f, 0.45, 1.12, 0), 0.06, C.timber);
    g.blob(f, -0.46, 1.12, 0, 0.06, 0.07, 0.07, C.straw, 0.1); g.blob(f, 0.46, 1.12, 0, 0.06, 0.07, 0.07, C.straw, 0.1);
    g.blob(f, 0, 1.42, 0, 0.12, 0.13, 0.12, C.sack, 0.05);
    g.cyl(f, 0, 1.3, 0, 0.07, 0.07, 0.03, 8, lin(0x7A6440), lin(0x7A6440), true);
    g.box(f, 0, 1.44, 0.115, 0.09, 0.012, 0.01, lin(0x5A3A24), lin(0x5A3A24));
  };
  K.target = function (g, f) {
    g.beam(P(f, -0.3, 0, -0.25), P(f, 0, 1.2, 0), 0.06, C.timber);
    g.beam(P(f, 0.3, 0, -0.25), P(f, 0, 1.2, 0), 0.06, C.timber);
    var ff = F(P(f, 0, 0, 0.08)[0], f.y, P(f, 0, 0, 0.08)[2], f.yaw);
    for (var i = 0; i < 3; i++) {
      var rr = 0.42 - i * 0.13, seg = 10, c = C.target[i % 2];
      for (var k = 0; k < seg; k++) {
        var a0 = k / seg * Math.PI * 2, a1 = (k + 1) / seg * Math.PI * 2, z = 0.02 * i;
        g.tri(P(ff, 0, 0.8, z), P(ff, Math.cos(a0) * rr, 0.8 + Math.sin(a0) * rr, z), P(ff, Math.cos(a1) * rr, 0.8 + Math.sin(a1) * rr, z), c);
      }
    }
  };
  K.banner = function (g, f, h, col, r) {
    g.box(f, 0, 0, 0, 0.1, h, 0.1, C.timber);
    g.cyl(f, 0, h, 0, 0.07, 0, 0.14, 5, C.gold, C.gold);
    g.box(f, 0.32, h - 0.12, 0, 0.66, 0.05, 0.05, C.timber);
    var top = h - 0.15, bot = h - 1.15;
    g.clothCard(P(f, 0.02, top, 0.03), P(f, 0.62, top, 0.03), P(f, 0.62, bot + 0.18, 0.03), P(f, 0.02, bot + 0.18, 0.03), col, 0.14, f.y + top, top - bot);
    g.clothCard(P(f, 0.02, bot + 0.18, 0.03), P(f, 0.62, bot + 0.18, 0.03), P(f, 0.32, bot, 0.03), P(f, 0.32, bot, 0.03), col, 0.14, f.y + top, top - bot);
  };
  K.table = function (g, f, r) {
    g.box(f, 0, 0.62, 0, 1.2, 0.07, 0.62, C.wood, C.woodLight);
    g.box(f, -0.45, 0, 0, 0.1, 0.62, 0.5, C.timber);
    g.box(f, 0.45, 0, 0, 0.1, 0.62, 0.5, C.timber);
    g.box(f, 0, 0.36, 0.55, 1.2, 0.06, 0.26, C.wood);
    g.box(f, 0, 0.36, -0.55, 1.2, 0.06, 0.26, C.wood);
    g.box(f, -0.45, 0, 0.55, 0.08, 0.36, 0.2, C.timber); g.box(f, 0.45, 0, 0.55, 0.08, 0.36, 0.2, C.timber);
    g.box(f, -0.45, 0, -0.55, 0.08, 0.36, 0.2, C.timber); g.box(f, 0.45, 0, -0.55, 0.08, 0.36, 0.2, C.timber);
    for (var i = 0; i < 3; i++) if (r() < 0.7) g.cyl(f, -0.35 + i * 0.35, 0.69, (r() - 0.5) * 0.3, 0.06, 0.06, 0.14, 6, C.woodLight, C.cut);
  };
  K.logPile = function (g, f, n, len) {
    var row = 0, k = 0;
    while (k < n) {
      var inRow = Math.max(1, 4 - row);
      for (var i = 0; i < inRow && k < n; i++, k++) g.log(f, 0, 0.17 + row * 0.29, (i - (inRow - 1) / 2) * 0.33, 0.16, len, C.bark, C.cut);
      row++;
    }
  };
  K.sawhorse = function (g, f) {
    g.beam(P(f, -0.4, 0, -0.2), P(f, -0.4, 0.62, 0.05), 0.06, C.timber);
    g.beam(P(f, -0.4, 0, 0.3), P(f, -0.4, 0.62, 0.05), 0.06, C.timber);
    g.beam(P(f, 0.4, 0, -0.2), P(f, 0.4, 0.62, 0.05), 0.06, C.timber);
    g.beam(P(f, 0.4, 0, 0.3), P(f, 0.4, 0.62, 0.05), 0.06, C.timber);
    g.log(f, 0, 0.72, 0.05, 0.13, 1.6, C.bark, C.cut);
  };
  K.planks = function (g, f) {
    /* sawn boards stacked to season: courses laid on stickers (cross battens) so air can pass,
     * the boards of uneven length, the top course a little askew */
    for (var c = 0; c < 4; c++) {
      var y = c * 0.085;
      [-0.6, 0, 0.6].forEach(function (x) { g.box(f, x, y, 0, 0.05, 0.035, 0.62, C.timber, C.timberTop); });
      for (var b = 0; b < 4; b++) {
        var len = 1.5 + ((b * 7 + c * 3) % 5) * 0.06, z = -0.21 + b * 0.14, off = ((b + c) % 3 - 1) * 0.05;
        var bf = c === 3 ? F(f.x, f.y, f.z, f.yaw + 0.04) : f;
        g.box(bf, off, y + 0.035, z, len, 0.045, 0.125, b % 2 ? C.plank : shade(C.plank, 0.92), b % 2 ? C.cut : shade(C.cut, 0.95));
      }
    }
  };  K.graves = function (g, f, n, r) {
    /* headstones and crosses, each over a grassed mound of earth with a few wild flowers */
    for (var i = 0; i < n; i++) {
      var x = (i % 3 - 1) * 0.75, z = Math.floor(i / 3) * 0.95, gf = partOn(f, x, z, (r() - 0.5) * 0.12);
      var lean = (r() - 0.5) * 0.08, sf = F(gf.x, gf.y, gf.z, gf.yaw);
      if (r() < 0.6) {
        g.box(sf, 0, -0.05, 0, 0.36, 0.5, 0.11, C.grave, C.stoneTop);
        g.cyl(F(P(sf, 0, 0, 0)[0], sf.y, P(sf, 0, 0, 0)[2], sf.yaw + Math.PI / 2), 0, 0.45, 0, 0.18, 0.18, 0.11, 8, C.grave, C.stoneTop);
        g.box(sf, 0, 0.18, 0.058, 0.2, 0.025, 0.006, shade(C.grave, 0.7), shade(C.grave, 0.7));
        g.box(sf, 0, 0.26, 0.058, 0.14, 0.02, 0.006, shade(C.grave, 0.7), shade(C.grave, 0.7));
      } else {
        g.box(sf, 0, -0.05, 0, 0.08, 0.7, 0.08, C.grave, C.stoneTop);
        g.box(sf, 0, 0.38, 0, 0.36, 0.08, 0.08, C.grave, C.stoneTop);
      }
      g.blob(gf, 0, 0.0, 0.42, 0.22, 0.08, 0.36, lin(0x6F8A3C), 0.2);
      for (var k = 0; k < 3; k++) if (r() < 0.6) g.blob(gf, (r() - 0.5) * 0.25, 0.07, 0.3 + r() * 0.3, 0.03, 0.025, 0.03, pick(C.bloom, r), 0);
    }
  };
  K.tree = function (g, f, s, r) {
    g.cyl(f, 0, 0, 0, 0.2 * s, 0.14 * s, 1.5 * s, 6, C.bark, C.bark, true);
    var cols = [C.leaf, C.leafDark, C.leafLight, C.hedge];
    g.leafBall(f, 0, 2.0 * s, 0, 1.05 * s, 0.75 * s, 1.05 * s, pick(cols, r), 0.2);
    for (var i = 0; i < 5; i++) {
      var a = i / 5 * Math.PI * 2 + r(), d = 0.62 * s;
      g.leafBall(f, Math.cos(a) * d, (1.75 + r() * 0.5) * s, Math.sin(a) * d, 0.6 * s, 0.5 * s, 0.6 * s, pick(cols, r), 0.25);
    }
    g.leafBall(f, 0, 2.55 * s, 0, 0.6 * s, 0.45 * s, 0.6 * s, C.leafLight, 0.2);
  };
  /* a birch: slim pale trunk with dark marks, a tall loose crown of light leaves */
  K.birch = function (g, f, s, r) {
    var bark = lin(0xE2DDD0), mark = lin(0x3E3830), lv = [lin(0x7C9F4A), C.leafLight, lin(0x8AA854)];
    g.cyl(f, 0, 0, 0, 0.12 * s, 0.07 * s, 2.6 * s, 6, bark, bark, true);
    for (var i = 0; i < 5; i++) { var y = (0.3 + i * 0.42 + r() * 0.15) * s, a = r() * 6.28; g.box(F(P(f, Math.cos(a) * 0.1 * s, 0, Math.sin(a) * 0.1 * s)[0], f.y, P(f, Math.cos(a) * 0.1 * s, 0, Math.sin(a) * 0.1 * s)[2], a), 0, y, 0, 0.05 * s, 0.04 * s, 0.04 * s, mark, mark); }
    for (var k = 0; k < 6; k++) {
      var aa = k / 6 * 6.28 + r(), d = (0.25 + r() * 0.3) * s;
      g.leafBall(f, Math.cos(aa) * d, (2.0 + k * 0.28 + r() * 0.3) * s, Math.sin(aa) * d, 0.48 * s, 0.55 * s, 0.48 * s, pick(lv, r), 0.25);
    }
    g.leafBall(f, 0, 3.5 * s, 0, 0.36 * s, 0.45 * s, 0.36 * s, lv[0], 0.2);
  };
  /* a small fruit tree: short crooked trunk, round crown hung with apples or pears */
  K.fruitTree = function (g, f, s, r) {
    var fruit = r() < 0.6 ? lin(0x9E2E25) : lin(0xB9B04A);
    g.beam(P(f, 0, 0, 0), P(f, 0.12 * s, 1.0 * s, 0.05 * s), 0.17 * s, C.bark);
    g.beam(P(f, 0.12 * s, 0.95 * s, 0.05 * s), P(f, -0.35 * s, 1.45 * s, 0), 0.09 * s, C.bark);
    g.beam(P(f, 0.12 * s, 0.95 * s, 0.05 * s), P(f, 0.5 * s, 1.4 * s, 0.2 * s), 0.09 * s, C.bark);
    g.leafBall(f, 0.05 * s, 1.8 * s, 0, 0.9 * s, 0.72 * s, 0.9 * s, C.leaf, 0.12);
    g.leafBall(f, -0.3 * s, 1.6 * s, 0.25 * s, 0.55 * s, 0.45 * s, 0.55 * s, C.leafDark, 0.25);
    g.leafBall(f, 0.35 * s, 2.05 * s, -0.15 * s, 0.5 * s, 0.4 * s, 0.5 * s, C.leafLight, 0.25);
    var crowns = [[0.05 * s, 1.8 * s, 0, 0.9 * s, 0.72 * s, 0.9 * s, 0, 0.12], [-0.3 * s, 1.6 * s, 0.25 * s, 0.55 * s, 0.45 * s, 0.55 * s, 0, 0.25], [0.35 * s, 2.05 * s, -0.15 * s, 0.5 * s, 0.4 * s, 0.5 * s, 0, 0.25]];
    for (var i = 0; i < 16; i++) { var cb = crowns[i < 9 ? 0 : 1 + (i & 1)], q = onBall(cb, r() * 6.28, -0.6 + r() * 1.5, 0.985); q[1] -= 0.02 * s; g.fruit(f, q, 0.075 * s, fruit); }
    if (r() < 0.5) for (var j = 0; j < 3; j++) g.blob(f, (r() - 0.5) * 1.6 * s, 0.04, (r() - 0.5) * 1.6 * s, 0.06 * s, 0.05 * s, 0.06 * s, fruit, 0);
  };
  /* a flowering shrub: lilac, elder or wild rose */
  K.shrub = function (g, f, s, r) {
    var bloom = pick([lin(0xB7A1C9), lin(0xF0EBDD), lin(0xD99AA6), lin(0xE8D27A)], r);
    var balls = [];
    for (var i = 0; i < 4; i++) { var b = [(r() - 0.5) * 0.7 * s, (0.35 + r() * 0.2) * s, (r() - 0.5) * 0.7 * s, (0.38 + r() * 0.12) * s, 0.36 * s, (0.38 + r() * 0.12) * s, 0, 0.25]; balls.push(b); g.leafBall(f, b[0], b[1], b[2], b[3], b[4], b[5], r() < 0.5 ? C.hedge : C.leaf, 0.25); }
    for (var k = 0; k < 12; k++) g.blossom(f, onBall(balls[k % 4], r() * 6.28, 0.05 + r() * 1.0, 0.93), 0.075 * s, bloom);
  };
  K.ringBench = function (g, f, rad) {
    var seg = 8, i;
    for (i = 0; i < seg; i++) {
      var a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2;
      var p0 = P(f, Math.cos(a0) * rad, 0.36, Math.sin(a0) * rad), p1 = P(f, Math.cos(a1) * rad, 0.36, Math.sin(a1) * rad);
      g.beam(p0, p1, 0.22, C.wood);
      g.box(f, Math.cos(a0) * rad, 0, Math.sin(a0) * rad, 0.08, 0.36, 0.08, C.timber);
    }
  };
  K.wellSmall = function (g, f) {
    /* a stone well: a ring of dressed blocks in two courses, dark water below the rim, two posts,
     * a shingled roof with a ridge, a windlass with its crank, a bucket hanging on its rope */
    var n = 10, i, c;
    for (c = 0; c < 2; c++) for (i = 0; i < n; i++) {
      var a = (i + c * 0.5) / n * Math.PI * 2, q = P(f, Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5), bf = F(q[0], f.y, q[2], f.yaw - a);
      g.box(bf, 0, c * 0.31, 0, 0.16, 0.3, 0.32, c ? C.stone : C.stoneDark, C.stoneTop);
    }
    g.cyl(f, 0, 0.42, 0, 0.42, 0.42, 0.01, 10, lin(0x2C3A3C), lin(0x2C3A3C));
    g.cyl(f, 0, 0.62, 0, 0.6, 0.6, 0.05, 10, C.stoneTop, C.stoneTop, true);
    [-1, 1].forEach(function (s) { g.box(f, s * 0.58, 0.55, 0, 0.09, 1.25, 0.09, C.timber, C.timberTop); });
    g.slab(P(f, -0.78, 1.95, 0), P(f, 0.78, 1.95, 0), P(f, 0.78, 1.58, 0.62), P(f, -0.78, 1.58, 0.62), 0.04, C.tile, C.tile);
    g.slab(P(f, 0.78, 1.95, 0), P(f, -0.78, 1.95, 0), P(f, -0.78, 1.58, -0.62), P(f, 0.78, 1.58, -0.62), 0.04, C.tileDark, C.tileDark);
    g.box(f, 0, 1.92, 0, 1.62, 0.07, 0.08, C.timber, C.timberTop);
    g.log(f, 0, 1.32, 0, 0.07, 1.12, C.wood, C.cut);
    g.beam(P(f, 0.62, 1.32, 0), P(f, 0.74, 1.32, 0), 0.03, C.iron); g.beam(P(f, 0.74, 1.32, 0), P(f, 0.74, 1.14, 0), 0.03, C.iron);
    g.beam(P(f, 0.05, 1.29, 0), P(f, 0.05, 0.92, 0), 0.012, lin(0x8A7350));
    g.cyl(f, 0.05, 0.72, 0, 0.09, 0.11, 0.18, 8, C.wood, C.woodLight, true); g.cyl(f, 0.05, 0.75, 0, 0.112, 0.112, 0.025, 8, C.iron, C.iron, true);
    g.beam(P(f, -0.05, 0.92, 0), P(f, 0.15, 0.92, 0), 0.012, C.iron);
  };
  K.trough = function (g, f) {
    /* a plank trough on two feet, water standing below the rim */
    [-0.45, 0.45].forEach(function (x) { var lf = partOn(f, x, 0); g.box(lf, 0, 0, 0, 0.1, 0.14 + (f.y - lf.y), 0.55, C.timber, C.timberTop); });
    g.box(f, 0, 0.14, 0, 1.2, 0.05, 0.42, C.plank, C.plank);
    [0.2, -0.2].forEach(function (z) { g.box(f, 0, 0.14, z, 1.2, 0.3, 0.04, C.plank, C.woodLight); });
    [0.58, -0.58].forEach(function (x) { g.box(f, x, 0.14, 0, 0.04, 0.3, 0.42, C.plank, C.woodLight); });
    g.box(f, 0, 0.37, 0, 1.12, 0.01, 0.36, C.water, C.water);
  };
  K.stones = function (g, f, n, r) {
    /* field rocks: irregular, settled a little into the ground, mossy on top */
    for (var i = 0; i < n; i++) {
      var sf = partOn(f, (r() - 0.5) * 0.9, (r() - 0.5) * 0.6, r() * 6), s = 0.16 + r() * 0.14;
      g.blob(sf, 0, s * 0.45, 0, s * (1 + r() * 0.4), s * (0.65 + r() * 0.3), s, pick([C.stone, C.stoneDark, lin(0x8E8A82)], r), 0.35);
      if (r() < 0.4) g.blob(sf, 0, s * 1.0, 0, s * 0.6, s * 0.12, s * 0.55, lin(0x6E8A3C), 0.3);
    }
  };
  K.oreCart = function (g, f, r) { K.cart(g, f, 'ore', r); };

  /* ---- lines on the ground: dry-stone walls, wattle fences, hedges, stepping stones ---- */
  K.stoneWall = function (g, pts, h, r) {
    /* a dry-stone wall: three courses of smaller stones of uneven length, each course breaking
     * the joints of the one below, narrowing as it rises, finished with coping stones set on edge */
    var cols = [C.stone, C.stoneDark, lin(0x9A968E), lin(0x847F78)];
    for (var s = 0; s < pts.length - 1; s++) {
      var a = pts[s], b = pts[s + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]), yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
      if (L < 0.05) continue;
      var courses = 3, ch = (h - 0.14) / courses;
      for (var c = 0; c < courses; c++) {
        var u = c % 2 ? -0.12 : 0, th = 0.44 - c * 0.05;
        while (u < L) {
          var len = 0.24 + r() * 0.24, u0 = Math.max(0, u), u1 = Math.min(L, u + len);
          if (u1 - u0 > 0.06) {
            var t = (u0 + u1) / 2 / L, x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t;
            var f = F(x, hAt(x, z) - 0.07, z, yaw + (r() - 0.5) * 0.08), hh = ch * (0.88 + r() * 0.14);
            g.box(f, (r() - 0.5) * 0.03, c * ch, 0, th, hh, (u1 - u0) - 0.015, pick(cols, r), C.stoneTop);
          }
          u += len;
        }
      }
      var nc = Math.max(1, Math.round(L / 0.15));
      for (var k = 0; k < nc; k++) {
        var tk = (k + 0.5) / nc, cx = a[0] + (b[0] - a[0]) * tk, cz = a[2] + (b[2] - a[2]) * tk;
        g.box(F(cx, hAt(cx, cz) - 0.07, cz, yaw + (r() - 0.5) * 0.12), 0, courses * ch - 0.01, 0, 0.32 + r() * 0.06, 0.13 + r() * 0.05, 0.11, pick(cols, r), C.stoneTop);
      }
    }
  };
  K.fenceLine = function (g, pts, h, closed, groundFollow) {
    var list = pts.slice(); if (closed) list.push(pts[0]);
    for (var s = 0; s < list.length - 1; s++) {
      var a = list[s], b = list[s + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.max(1, Math.round(L / 0.8)), prev = null;
      if (W.perches && L > 1.2) (function (a, b) { W.perches.push({ y: Math.max(hAt(a[0], a[2]), hAt(b[0], b[2])) + h + 0.03, at: function (u) { return [a[0] + (b[0] - a[0]) * u, a[2] + (b[2] - a[2]) * u]; }, yaw: Math.atan2(b[0] - a[0], b[2] - a[2]), fence: true }); })(a, b);
      for (var i = 0; i <= n; i++) {
        var t = i / n, x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t;
        var y = groundFollow ? hAt(x, z) - 0.04 : a[1] + (b[1] - a[1]) * t;
        g.box(F(x, y, z, 0), 0, 0, 0, 0.07, h + 0.08, 0.07, C.timber, C.timberTop);
        if (prev) { g.beam([prev[0], prev[1] + h * 0.45, prev[2]], [x, y + h * 0.45, z], 0.04, C.wood); g.beam([prev[0], prev[1] + h * 0.85, prev[2]], [x, y + h * 0.85, z], 0.04, C.wood); }
        prev = [x, y, z];
      }
    }
  };
  K.hedge = function (g, pts, h, r) {
    /* a clipped hedge: one continuous body of overlapping rounded masses with a level-ish top,
     * a few dark stems showing at the foot, and the odd flower of a climbing rose */
    var greens = [C.hedge, lin(0x5A8A3E), lin(0x4E7E38)];
    for (var s = 0; s < pts.length - 1; s++) {
      var a = pts[s], b = pts[s + 1], L = Math.hypot(b[0] - a[0], b[2] - a[2]), yaw = Math.atan2(b[0] - a[0], b[2] - a[2]);
      if (L < 0.05) continue;
      var n = Math.max(2, Math.round(L / 0.4));
      for (var i = 0; i <= n; i++) {
        var t = i / n, x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t, f = F(x, hAt(x, z) - 0.05, z, yaw);
        g.leafBall(f, 0, h * 0.42, 0, 0.3, h * 0.46, 0.34, pick(greens, r), 0.06);
        g.leafBall(f, (r() - 0.5) * 0.08, h * 0.78, (r() - 0.5) * 0.1, 0.26, h * 0.2, 0.3, pick(greens, r), 0.08);
        if (r() < 0.3) g.beam(P(f, (r() - 0.5) * 0.2, 0, 0.1), P(f, (r() - 0.5) * 0.15, h * 0.3, 0.05), 0.025, C.bark);
        if (r() < 0.12) g.blossom(f, onBall([0, h * 0.42, 0, 0.3, h * 0.46, 0.34, 0, 0.06], (r() < 0.5 ? 0 : Math.PI) + (r() - 0.5) * 0.9, (r() - 0.2) * 0.9, 0.95), 0.035, pick(C.bloom, r));
      }
    }
  };
  /* a picket fence between two ground points (pickets follow the terrain) */
  K.pickets = function (g, a, b, h, col) {
    var L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 0.2) return;
    var n = Math.max(2, Math.round(L / 0.17)), yaw = Math.atan2(b[0] - a[0], b[1] - a[1]), prev = null, i;
    /* the fence's top is somewhere for the birds to land */
    if (W.perches && L > 0.9) W.perches.push({ y: Math.max(hAt(a[0], a[1]), hAt(b[0], b[1])) + h + 0.02, at: function (u) { return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]; }, yaw: yaw, fence: true });
    for (i = 0; i <= n; i++) {
      var t = i / n, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, y = hAt(x, z) - 0.05;
      var f = F(x, y, z, yaw), post = i === 0 || i === n || i % 6 === 0;
      if (post) g.box(f, 0, 0, 0, 0.09, h + 0.12, 0.09, C.timber, C.timberTop);
      else { g.box(f, 0, 0, 0, 0.07, h, 0.035, col); g.cyl(f, 0, h, 0, 0.04, 0.0, 0.08, 4, col, col); }
      if (prev) { g.beam([prev[0], prev[1] + h * 0.3, prev[2]], [x, y + h * 0.3, z], 0.04, shade(col, 0.85)); g.beam([prev[0], prev[1] + h * 0.75, prev[2]], [x, y + h * 0.75, z], 0.04, shade(col, 0.85)); }
      prev = [x, y, z];
    }
  };
  /* lupines, foxgloves and daisies: a cottage-garden border */
  K.cottageFlowers = function (g, f, len, depth, r) {
    if (W.flowerSpots) W.flowerSpots.push([f.x, f.y, f.z]);
    /* a cottage border: loose, mixed and full - soft green clumps, daisies, flower heads in
     * drifts, and foxglove spires at the back - on a strip of dark soil */
    g.tag = 3; g.box(f, 0, -0.04, 0, len, 0.07, depth, C.soilDark, C.soil); g.tag = 0;
    var greens = [C.leafLight, C.leaf, lin(0x7DA651)], cols = [pick(C.bloom, r), pick(C.bloom, r), pick(C.bloom, r)];
    var n = Math.max(3, Math.round(len / 0.16)), i, k;
    for (i = 0; i < n; i++) {
      var x = -len / 2 + (i + 0.5) / n * len + (r() - 0.5) * 0.05, back = r() < 0.5, z = (back ? -1 : 1) * depth * 0.2 + (r() - 0.5) * 0.06;
      var sz = 0.06 + r() * 0.04, drift = cols[Math.floor((i / n) * 3)];
      g.leafBall(f, x, sz * 0.8, z, sz * 1.15, sz, sz * 1.15, pick(greens, r), 0.18);
      var kind = r();
      if (kind < 0.25) {                                         /* daisies: white rays, a gold eye */
        for (k = 0; k < 3; k++) { var dx = x + (r() - 0.5) * 0.1, dz = z + (r() - 0.5) * 0.08, dy = sz * 1.7 + r() * 0.05; g.cyl(f, dx, dy, dz, 0.032, 0.032, 0.008, 7, lin(0xF4F0E6), lin(0xF4F0E6)); g.cyl(f, dx, dy + 0.008, dz, 0.012, 0.012, 0.006, 5, lin(0xE8B83A), lin(0xE8B83A)); }
      } else if (kind < 0.8) {                                   /* clustered heads */
        for (k = 0; k < 3; k++) g.blob(f, x + (r() - 0.5) * 0.09, sz * 1.6 + r() * 0.06, z + (r() - 0.5) * 0.08, 0.025, 0.02, 0.025, k ? drift : shade(drift, 1.12), 0);
      } else if (back) {                                         /* a foxglove spire at the back */
        var top = 0.36 + r() * 0.12;
        g.beam(P(f, x, 0.06, z), P(f, x, top, z), 0.012, C.leafDark);
        for (k = 0; k < 5; k++) g.blob(f, x, top - k * 0.05, z, 0.022, 0.022, 0.022, k % 2 ? drift : shade(drift, 0.85), 0);
      }
    }
  };
  K.gate = function (g, f, w) {             /* f at the gate centre, gate in the frame's x */
    g.box(f, -w / 2 - 0.06, 0, 0, 0.14, 1.05, 0.14, C.timber, C.timberTop);
    g.box(f, w / 2 + 0.06, 0, 0, 0.14, 1.05, 0.14, C.timber, C.timberTop);
    for (var i = 0; i < 4; i++) g.box(f, -w / 2 + (i + 0.5) / 4 * w, 0.05, 0, w / 4 * 0.8, 0.75, 0.05, C.wood);
    g.box(f, 0, 0.3, 0.03, w, 0.07, 0.05, C.timber);
    g.box(f, 0, 0.62, 0.03, w, 0.07, 0.05, C.timber);
  };
  K.steps = function (g, p0, p1, r) {
    var L = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]), n = Math.max(2, Math.round(L / 0.55)), cols = [lin(0x8C8D90), lin(0x9A9A9C), lin(0x7B7C80)];
    for (var i = 0; i <= n; i++) {
      var t = i / n, x = p0[0] + (p1[0] - p0[0]) * t + (r() - 0.5) * 0.12, z = p0[1] + (p1[1] - p0[1]) * t + (r() - 0.5) * 0.12;
      g.drapeStone(x, z, 0.2 + r() * 0.05, 7, hAt, 0.045, pick(cols, r), r, r() * 6);
    }
  };


  /* whole plants sway as one: trunk, branches, crown, fruit and blossoms share the wind */
  ['tree', 'birch', 'fruitTree', 'shrub', 'flowerBed', 'cottageFlowers', 'herbGarden'].forEach(function (name) {
    var orig = K[name]; if (!orig) return;
    K[name] = function (g, f) {
      var prev = g.swayBase; g.swayBase = f.y;
      try { return orig.apply(this, arguments); } finally { g.swayBase = prev; }
    };
  });
  K.hedge = (function (orig) {
    return function (g, pts, h, r) {
      var prev = g.swayBase, y0 = 1e9;
      pts.forEach(function (q) { y0 = Math.min(y0, hAt(q[0], q[2])); });
      g.swayBase = y0 - 0.05;
      try { return orig.apply(this, arguments); } finally { g.swayBase = prev; }
    };
  })(K.hedge);
  /* ---------------------------------------------------------------------
   * THE FOOTINGS — no building floats. Where the ground falls away below a
   * building's stone plinth (steep slopes), the plinth is carried down to the
   * terrain in coursed masonry, a hair inside the plinth face so it only shows
   * where there was a gap.
   * ------------------------------------------------------------------- */
  function groundSkirt(g, R, r) {
    var pl = R.plinth; if (!pl) return 0;
    var f = F(R.x, 0, R.z, R.yaw), inset = 0.03, depth = 0.4, made = 0;
    var bottom = R.y + pl.bottom, top = bottom + 0.3;
    var edges = [
      [[pl.x0, pl.z1], [pl.x1, pl.z1], [0, -1]], [[pl.x1, pl.z1], [pl.x1, pl.z0], [-1, 0]],
      [[pl.x1, pl.z0], [pl.x0, pl.z0], [0, 1]], [[pl.x0, pl.z0], [pl.x0, pl.z1], [1, 0]],
    ];
    edges.forEach(function (ed) {
      var a = ed[0], b = ed[1], inn = ed[2], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 0.45)), i;
      for (i = 0; i < n; i++) {
        var t0 = i / n, t1 = (i + 1) / n;
        var lx0 = a[0] + (b[0] - a[0]) * t0, lz0 = a[1] + (b[1] - a[1]) * t0, lx1 = a[0] + (b[0] - a[0]) * t1, lz1 = a[1] + (b[1] - a[1]) * t1;
        var w0 = toWorld(R, lx0, lz0), w1 = toWorld(R, lx1, lz1);
        var gy = Math.min(hAt(w0[0], w0[1]), hAt(w1[0], w1[1]), hAt((w0[0] + w1[0]) / 2, (w0[1] + w1[1]) / 2));
        if (gy > bottom - 0.03) continue;                     /* the plinth already reaches the ground */
        var y0 = gy - 0.3, cx = (lx0 + lx1) / 2 + inn[0] * (inset + depth / 2), cz = (lz0 + lz1) / 2 + inn[1] * (inset + depth / 2);
        var w = Math.abs(lx1 - lx0) + Math.abs(lz1 - lz0) + 0.02, alongX = Math.abs(lx1 - lx0) > Math.abs(lz1 - lz0);
        for (var y = y0, row = 0; y < top; y += 0.32, row++) {
          var hh = Math.min(0.32, top - y), col = r() < 0.5 ? C.stone : (r() < 0.5 ? C.stoneDark : C.cobble);
          g.box(f, cx, y, cz, alongX ? w : depth, hh * 0.98, alongX ? depth : w, shade(col, 0.88 + 0.16 * r()), C.stoneTop);
        }
        made++;
      }
    });
    return made;
  }

  /* ---------------------------------------------------------------------
   * THE LINKS — neighbours that belong together
   * ------------------------------------------------------------------- */
  var LINKABLE = { house: 1, townhouse: 1, tavern: 1, bakery: 1, blacksmith: 1, manor: 1, chapel: 1, granary: 1, warehouse: 1, sawmill: 1, barracks: 1, townhall: 1, stockpile: 1, fishing_hut: 1, woodcutter: 1 };
  var HOMEY = { house: 1, townhouse: 1, manor: 1 };
  var CIVIC = { market: 1, townhall: 1, tavern: 1, church: 1, chapel: 1, castle: 1 };

  /* the extent of building B's wall box seen in A's frame */
  function extentIn(A, B) {
    var pts = [[B.x0, B.z0], [B.x1, B.z0], [B.x1, B.z1], [B.x0, B.z1]].map(function (q) { var w = toWorld(B, q[0], q[1]); return toLocal(A, w[0], w[1]); });
    var o = { x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
    pts.forEach(function (q) { o.x0 = Math.min(o.x0, q[0]); o.x1 = Math.max(o.x1, q[0]); o.z0 = Math.min(o.z0, q[1]); o.z1 = Math.max(o.z1, q[1]); });
    return o;
  }
  function wp(A, lx, ly, lz) { return P(A.f, lx, ly, lz); }

  function linkPair(g, A, B, civicNear, r, st) {
    var e = extentIn(A, B), d = angDiff(B.yaw, A.yaw), same = Math.abs(d) < 0.15, opposite = Math.abs(Math.abs(d) - Math.PI) < 0.15;
    var lc = toLocal(A, B.x, B.z), allow = [A.id, B.id];
    /* ---- side by side ---- */
    if (Math.abs(lc[1]) < 1.6 && (e.x0 > A.x1 || e.x1 < A.x0)) {
      var right = e.x0 > A.x1, gx0 = right ? A.x1 : e.x1, gx1 = right ? e.x0 : A.x0, gap = gx1 - gx0;
      if (gap < 0.4 || gap > 7.5) return false;
      var zf = Math.min(A.z1, e.z1), zb = Math.max(A.z0, e.z0);           /* the shared depth */
      if (zf - zb < 1.2) return false;
      var yA = A.y, yB = B.y, ymid = (yA + yB) / 2;
      /* (1) THE BRIDGE ROOM: aligned cottages with a narrow gap become a terrace */
      if (same && gap <= 4.4 && Math.abs(A.z1 - e.z1) < 0.4 && Math.abs(A.z0 - e.z0) < 0.4 && HOMEY[A.type] && HOMEY[B.type] && A.slope && Math.abs(yA - yB) < 0.3 && r() < 0.75) {
        bridgeRoom(g, A, B, gx0, gx1, zb, zf, r);
        st.bridges++;
        /* the passage under it leads to a back garden */
        backGarden(g, A, B, gx0, gx1, zb, r, st, allow);
        return true;
      }
      /* (2) A GARDEN WALL with a gate along the fronts, and a shared back garden */
      var lineZ = Math.min(A.z1, e.z1) - 0.15;
      var p0 = toWorld(A, gx0 + 0.05, lineZ), p1 = toWorld(A, gx1 - 0.05, lineZ);
      if (segOK(p0, p1, A.id, { allow: allow })) {
        var gw = Math.min(1.1, gap * 0.45), gm = (gx0 + gx1) / 2;
        var wallStyle = r();
        var q0 = toWorld(A, gm - gw / 2 - 0.08, lineZ), q1 = toWorld(A, gm + gw / 2 + 0.08, lineZ);
        var a3 = [p0[0], 0, p0[1]], b3 = [q0[0], 0, q0[1]], c3 = [q1[0], 0, q1[1]], d3 = [p1[0], 0, p1[1]];
        if (wallStyle < 0.5) { K.stoneWall(g, [a3, b3], 0.85, r); K.stoneWall(g, [c3, d3], 0.85, r); }
        else if (wallStyle < 0.8) { K.fenceLine(g, [a3, b3], 0.75, false, true); K.fenceLine(g, [c3, d3], 0.75, false, true); }
        else { K.hedge(g, [a3, b3], 0.95, r); K.hedge(g, [c3, d3], 0.95, r); }
        var gc = toWorld(A, gm, lineZ);
        K.gate(g, F(gc[0], hAt(gc[0], gc[1]) - 0.04, gc[1], A.yaw), gw);
        claimSeg(p0, p1, 0.3);
        st.walls++;
        backGarden(g, A, B, gx0, gx1, zb, r, st, allow);
        return true;
      }
      return false;
    }
    /* ---- face to face across a lane: lanterns or bunting overhead ---- */
    if (Math.abs(lc[0]) < 2.4 && lc[1] > A.z1 + 3 && lc[1] < A.z1 + 16 && opposite) {
      var la = wp(A, clamp(lc[0] * 0.5, A.x0 + 0.4, A.x1 - 0.4), Math.max(A.eave, 1.2) - 0.05, A.z1 + 0.08);
      var lb0 = toLocal(B, A.x, A.z), lb = wp(B, clamp(lb0[0] * 0.5, B.x0 + 0.4, B.x1 - 0.4), Math.max(B.eave, 1.2) - 0.05, B.z1 + 0.08);
      var L = Math.hypot(lb[0] - la[0], lb[2] - la[2]);
      var pts = g.rope(la, lb, 0.25 + L * 0.03, 0.03, C.rope, 10);
      if (civicNear && r() < 0.7) { bunting(g, pts, r); st.bunting++; }
      else { lanternString(g, pts, r); st.lanterns++; }
      wallHook(g, A, la); wallHook(g, B, lb);
      return true;
    }
    /* ---- back to back: a hedge or fence between the gardens, sometimes a shared well ---- */
    if (Math.abs(lc[0]) < 2.4 && lc[1] < A.z0 - 2 && lc[1] > A.z0 - 12 && opposite) {
      var mid = (A.z0 + e.z1) / 2, xa = Math.max(A.x0, e.x0) - 0.2, xb = Math.min(A.x1, e.x1) + 0.2;
      var s0 = toWorld(A, xa, mid), s1 = toWorld(A, xb, mid);
      if (xb - xa > 1.5 && segOK(s0, s1, A.id, { allow: allow })) {
        if (r() < 0.5) K.hedge(g, [[s0[0], 0, s0[1]], [s1[0], 0, s1[1]]], 0.9, r);
        else K.fenceLine(g, [[s0[0], 0, s0[1]], [s1[0], 0, s1[1]]], 0.75, false, true);
        claimSeg(s0, s1, 0.3);
        st.hedges++;
        return true;
      }
    }
    return false;
  }
  function wallHook(g, R, p) { g.box(F(p[0], p[1] - 0.05, p[2], R.yaw), 0, 0, -0.05, 0.06, 0.1, 0.16, C.iron); }

  function bunting(g, pts, r) {
    for (var i = 0; i < pts.length - 1; i++) {
      var a = pts[i], b = pts[i + 1], m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 0.32, (a[2] + b[2]) / 2];
      var col = C.flag[(i + Math.floor(r() * 2)) % C.flag.length];
      g.tri(a, b, m, col); g.tri(b, a, m, shade(col, 0.85));
    }
  }
  function lanternString(g, pts, r) {
    for (var i = 2; i < pts.length - 1; i += 3) {
      var p = pts[i], f = F(p[0], p[1] - 0.32, p[2], 0);
      g.box(f, 0, 0.22, 0, 0.02, 0.12, 0.02, C.iron);
      g.box(f, 0, 0, 0, 0.16, 0.03, 0.16, C.iron);
      g.box(f, 0, 0.03, 0, 0.11, 0.16, 0.11, C.fire, C.fireTop);
      g.box(f, 0, 0.19, 0, 0.17, 0.03, 0.17, C.iron);
    }
  }

  /* an upper room bridging two houses, with its own small roof, over an open arch */
  function bridgeRoom(g, A, B, x0, x1, zb, zf, r) {
    var s = A.slope, f = F(A.x, A.y, A.z, A.yaw), i;
    var lx0 = x0 - 0.03, lx1 = x1 + 0.03, w = lx1 - lx0, cx = (lx0 + lx1) / 2;
    var zc = s.zc, run = s.zEave - s.zc;
    /* the neighbours' roof line, mirrored about the ridge, a hair below so their overhangs cover the joins */
    function yRoof(z) { return s.a + s.b * (zc + Math.abs(z - zc)) - 0.04; }
    var wz1 = Math.min(A.z1, zf) - 0.03, wz0 = Math.max(A.z0, zb) + 0.03, y0 = 0.95;
    var wall = A.wallCol || C.plaster, tile = A.roofCol || C.tile;
    /* the room: front and back walls rise into the roof, the floor beam spans the arch */
    [[wz1 - 0.06, 1], [wz0 + 0.06, -1]].forEach(function (q) {
      var z = q[0], top = yRoof(z) + 0.02;
      g.box(f, cx, y0, z, w, top - y0, 0.12, wall, wall);
      var fz = z + q[1] * 0.065;
      g.box(f, cx, y0 - 0.04, fz, w + 0.02, 0.1, 0.05, C.timber);
      g.box(f, cx, top - 0.22, fz, w + 0.02, 0.08, 0.05, C.timber);
      g.box(f, lx0 + 0.06, y0, fz, 0.1, top - y0 - 0.15, 0.05, C.timber);
      g.box(f, lx1 - 0.06, y0, fz, 0.1, top - y0 - 0.15, 0.05, C.timber);
      g.beam(P(f, lx0 + 0.1, y0 + 0.02, fz), P(f, cx - 0.32, top - 0.24, fz), 0.07, C.timber);
      g.beam(P(f, lx1 - 0.1, y0 + 0.02, fz), P(f, cx + 0.32, top - 0.24, fz), 0.07, C.timber);
    });
    g.box(f, cx, y0 - 0.16, (wz0 + wz1) / 2, w + 0.02, 0.14, wz1 - wz0, C.timber, C.timber);
    /* a lit window on the front, with a flower box */
    var ww = Math.min(0.5, w * 0.3), wy = y0 + 0.18, wh = Math.min(0.45, yRoof(wz1) - y0 - 0.45);
    if (wh > 0.2) {
      g.box(f, cx, wy, wz1 + 0.005, ww, wh, 0.03, C.glass);
      g.box(f, cx, wy + wh, wz1 + 0.01, ww + 0.1, 0.06, 0.05, C.timber);
      g.box(f, cx, wy - 0.1, wz1 + 0.06, ww + 0.14, 0.1, 0.14, C.plank);
      for (i = 0; i < 4; i++) g.blob(f, cx - ww / 2 + (i + 0.5) / 4 * ww, wy + 0.02, wz1 + 0.08, 0.07, 0.06, 0.06, i % 2 ? pick(C.bloom, r) : C.leaf, 0);
    }
    /* the roof: two thick slabs on the neighbours' slope, reaching under their overhangs */
    var xa = lx0 - 0.25, xb = lx1 + 0.25, th = 0.08;
    [1, -1].forEach(function (sd) {
      var zr = zc + sd * run, yr = yRoof(zr), yc = yRoof(zc);
      var a = P(f, xa, yc, zc), b = P(f, xb, yc, zc), c = P(f, xb, yr, zr), d = P(f, xa, yr, zr);
      var a2 = P(f, xa, yc - th, zc), b2 = P(f, xb, yc - th, zc), c2 = P(f, xb, yr - th, zr), d2 = P(f, xa, yr - th, zr);
      if (sd > 0) { g.quad(d, c, b, a, tile); g.quad(a2, b2, c2, d2, shade(tile, 0.55)); g.quad(d2, c2, c, d, shade(C.timber, 1)); }
      else { g.quad(a, b, c, d, shade(tile, 0.9)); g.quad(d2, c2, b2, a2, shade(tile, 0.55)); g.quad(c2, d2, d, c, shade(C.timber, 1)); }
    });
    g.beam(P(f, xa, yRoof(zc) + 0.03, zc), P(f, xb, yRoof(zc) + 0.03, zc), 0.1, shade(tile, 0.75));
  }

  /* behind a linked pair: a vegetable patch, a washing line, a bench or hens */
  function backGarden(g, A, B, gx0, gx1, zb, r, st, allow) {
    var gm = (gx0 + gx1) / 2, gw = gx1 - gx0;
    /* the washing line on its own two posts in the shared back garden, clear of every roof
     * and wall (lines tied to the eaves crossed the overhangs and the bridge rooms) */
    if (r() < 0.75) {
      var lz2 = zb - 1.25, xa = gx0 - 0.35, xb = gx1 + 0.35;
      var w0 = toWorld(A, xa, lz2), w1 = toWorld(A, xb, lz2);
      if (segOK(w0, w1, A.id, { allow: allow })) {
        var g0 = hAt(w0[0], w0[1]) - 0.04, g1 = hAt(w1[0], w1[1]) - 0.04, ph = 1.75;
        g.box(F(w0[0], g0, w0[1], A.yaw), 0, 0, 0, 0.08, ph + 0.05, 0.08, C.timber, C.timberTop);
        g.box(F(w1[0], g1, w1[1], A.yaw), 0, 0, 0, 0.08, ph + 0.05, 0.08, C.timber, C.timberTop);
        var p0 = [w0[0], g0 + ph, w0[1]], p1 = [w1[0], g1 + ph, w1[1]];
        var pts = g.rope(p0, p1, 0.12, 0.025, C.rope, 8), i;
        for (i = 1; i < pts.length - 1; i++) {
          if (r() < 0.25) continue;
          var q = pts[i], q2 = pts[i + 1] || pts[i], cw = 0.16 + r() * 0.1, ch = 0.45 + r() * 0.3, col = pick(C.cloth, r);
          var dx = (q2[0] - q[0]), dz = (q2[2] - q[2]), dl = Math.hypot(dx, dz) || 1;
          dx = dx / dl * cw; dz = dz / dl * cw;
          g.clothCard([q[0] - dx, q[1], q[2] - dz], [q[0] + dx, q[1], q[2] + dz], [q[0] + dx, q[1] - ch, q[2] + dz], [q[0] - dx, q[1] - ch, q[2] - dz], col, 0.1);
        }
        claimSeg(w0, w1, 0.35);
        st.laundry++;
      }
    }
    /* behind: a patch, hens or a bench, where the ground is free */
    var lz = zb - 2.3, c = toWorld(A, gm, lz);
    if (placeOK(c[0], c[1], Math.min(1.0, gw * 0.4), A.id, { allow: allow })) {
      var f = onGround(c[0], c[1], A.yaw, 0.6), k = r();
      if (k < 0.45) K.herbGarden(g, f, Math.min(1.8, gw * 0.7), 1.1, r);
      else if (k < 0.7) K.coop(g, F(f.x, f.y, f.z, A.yaw + Math.PI), r);
      else K.bench(g, F(f.x, f.y, f.z, A.yaw + Math.PI));
      claim(c[0], c[1], Math.min(1.0, gw * 0.4)); solid(c[0], c[1], Math.min(0.7, gw * 0.3));
    }
  }

  /* where three or more houses gather: a shade tree with a ring bench, a well, or flowers */
  function nooks(g, homes, r, st) {
    var used = [];
    homes.forEach(function (H) {
      var near = homes.filter(function (o) { return o !== H && Math.hypot(o.x - H.x, o.z - H.z) < 13; });
      if (near.length < 2) return;
      var cx = H.x, cz = H.z;
      near.forEach(function (o) { cx += o.x; cz += o.z; });
      cx /= near.length + 1; cz /= near.length + 1;
      if (used.some(function (u) { return Math.hypot(u[0] - cx, u[1] - cz) < 18; })) return;
      /* search a free spot near the cluster's heart */
      for (var ring = 0; ring < 4; ring++) for (var a = 0; a < 8; a++) {
        var x = cx + Math.cos(a / 8 * Math.PI * 2) * ring * 2.2, z = cz + Math.sin(a / 8 * Math.PI * 2) * ring * 2.2;
        if (!placeOK(x, z, 1.6, null, { free: true, slope: 0.5 })) continue;
        var f = onGround(x, z, r() * 6, 1.4), k = r();
        if (k < 0.55) { K.tree(g, f, 1.1 + r() * 0.3, r); K.ringBench(g, f, 0.9); (W.wornSpots || (W.wornSpots = [])).push([f.x, f.z, 1.6]); }
        else if (k < 0.8) { K.wellSmall(g, f); (W.wornSpots || (W.wornSpots = [])).push([f.x, f.z, 1.7]); K.flowerBed(g, F(P(f, 0, 0, 1.2)[0], f.y, P(f, 0, 0, 1.2)[2], f.yaw), 1.2, r); }
        else { K.flowerBed(g, f, 1.6, r); K.lanternPost(g, F(P(f, 1.1, 0, 0)[0], f.y, P(f, 1.1, 0, 0)[2], f.yaw)); K.bench(g, F(P(f, 0, 0, -0.9)[0], f.y, P(f, 0, 0, -0.9)[2], f.yaw)); }
        claim(x, z, 1.8); solid(x, z, 1.0);
        used.push([cx, cz]);
        st.nooks++;
        ring = 9; break;
      }
    });
  }

  /* ---------------------------------------------------------------------
   * THE STREETS — lamp posts along the roads of the town, carts, barrels and
   * crates at the roadside, flower strips by the homes. Placed by themselves
   * wherever roads run near buildings; nothing ever stands ON a road.
   * ------------------------------------------------------------------- */
  /* the far end of a dead-end road is where a cart turns round: nothing is set down there */
  function deadEndSide(road, n, cx, cz, d) {
    var nb = 0, back = road[(cz - d[1]) * n + (cx - d[0])];
    [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (q) { if (road[(cz + q[1]) * n + (cx + q[0])]) nb++; });
    return nb === 0 || (nb === 1 && back);
  }
  function streets(gOf, list, seed, st) {
    var road = W.grid && W.grid.road; if (!road) return;
    var homes = list.filter(function (R) { return R.type !== 'stone_wall' && R.type !== 'farm'; });
    function nearTown(x, z, d) { for (var i = 0; i < homes.length; i++) if (Math.abs(homes[i].x - x) < d && Math.abs(homes[i].z - z) < d) return homes[i]; return null; }
    var lamps = [], clutter = [], n = W.res;
    function far(list2, x, z, d) { for (var i = 0; i < list2.length; i++) if (Math.hypot(list2[i][0] - x, list2[i][1] - z) < d) return false; return true; }
    for (var cz = 1; cz < n - 1; cz++) for (var cx = 1; cx < n - 1; cx++) {
      var idx = cz * n + cx; if (!road[idx]) continue;
      var x = -W.half + cx * W.cell + W.cell / 2, z = -W.half + cz * W.cell + W.cell / 2;
      var near = nearTown(x, z, 16); if (!near) continue;
      var r = rngFrom(hashStr(cx + ':' + cz) ^ seed);
      /* the roadside: an edge of this road cell that borders a non-road cell */
      var sides = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(function (d) { return !road[(cz + d[1]) * n + (cx + d[0])] && !deadEndSide(road, n, cx, cz, d); });
      if (!sides.length) continue;
      var d = sides[Math.floor(r() * sides.length)];
      var off = W.cell / 2 + 0.55, px = x + d[0] * off + (d[1] ? (r() - 0.5) * 2 : 0), pz = z + d[1] * off + (d[0] ? (r() - 0.5) * 2 : 0);
      var facing = Math.atan2(-d[0], -d[1]);          /* +z of the prop looks back at the road */
      /* a lamp post every ~10 units of street */
      if (far(lamps, px, pz, 9.5) && placeOK(px, pz, 0.35, null, { anyOwner: true })) {
        K.lanternPost(gOf(px, pz), F(px, groundMin([[px, pz], [px + 0.12, pz], [px - 0.12, pz], [px, pz + 0.12], [px, pz - 0.12]]) - 0.05, pz, facing + Math.PI / 2), 2.1);   /* a post goes into the ground */
        lamps.push([px, pz]); claim(px, pz, 0.45); solid(px, pz, 0.14); st.lamps = (st.lamps || 0) + 1;
        continue;
      }
      /* roadside life: a cart, a barrel stack, crates, or a flower strip by a home */
      if (r() < 0.32 && far(clutter, px, pz, 6.5)) {
        var k = r(), rad = k < 0.25 ? 0.95 : 0.55;
        if (!placeOK(px, pz, rad, null, { anyOwner: true, slope: 0.3 })) continue;
        var g = gOf(px, pz), f = F(px, seat(px, pz, rad * 0.8), pz, facing + (r() - 0.5) * 0.6);
        if (k < 0.25) K.cart(g, F(f.x, f.y, f.z, facing + Math.PI / 2 + (r() - 0.5) * 0.5), pick(['hay', 'sacks', 'logs', 'bread'], r), r);
        else if (k < 0.5) { K.barrel(g, f, -0.28, 0, 1); K.barrel(g, f, 0.3, 0.05, 0.95); if (r() < 0.5) K.barrel(g, F(f.x, f.y + 0.62, f.z, f.yaw), 0, 0, 0.9); }
        else if (k < 0.72) { K.crate(g, f, -0.25, 0, 0.5, 0.2); K.crate(g, f, 0.3, 0.06, 0.42, -0.3); if (r() < 0.5) K.sacks(g, F(P(f, 0, 0, 0.5)[0], f.y, P(f, 0, 0, 0.5)[2], f.yaw), 2, r); }
        else if (HOMEY[near.type]) K.flowerBed(g, f, 1.2 + r() * 0.6, r);
        else K.barrel(g, f, 0, 0, 1);
        clutter.push([px, pz]); claim(px, pz, rad); solid(px, pz, rad * 0.75); st.clutter = (st.clutter || 0) + 1;
      }
    }
  }

  /* THE WORN ROADS — ruts, pebbles and grassy verges on every town road, cobbles near
   * the market, town hall, tavern and church, and stepping-stone paths from doors */
  function roadDetail(gOf, list, seed, st) {
    var road = W.grid && W.grid.road; if (!road) return;
    var n = W.res, civic = list.filter(function (R) { return R.type === 'market' || R.type === 'townhall' || R.type === 'tavern' || R.type === 'church'; });
    var town = list.filter(function (R) { return R.type !== 'stone_wall' && R.type !== 'farm'; });
    function near(arr, x, z, d) { for (var i = 0; i < arr.length; i++) if (Math.abs(arr[i].x - x) < d && Math.abs(arr[i].z - z) < d) return true; return false; }
    var cobbleCols = [lin(0x8C8D90), lin(0x7B7C80), lin(0x9A9A9C), lin(0x6C6D71), lin(0x85837F)];
    /* the engine's road deck sits a little above the terrain: sample its real height */
    var deck = new Map();
    safe(function () {
      var grp = window.__engine.scene.getObjectByName('roads');
      grp && grp.traverse(function (o) {
        if (!o.isMesh || !o.geometry || !o.geometry.attributes.position) return;
        var p = o.geometry.attributes.position.array, ox = o.position.x, oy = o.position.y, oz = o.position.z;
        for (var q = 0; q < p.length; q += 3) {
          var vx = p[q] + ox, vz = p[q + 2] + oz, key = Math.floor(vx * 2) + ',' + Math.floor(vz * 2), arr = deck.get(key);
          if (!arr) deck.set(key, arr = []);
          arr.push(vx, p[q + 1] + oy, vz);
        }
      });
    });
    function rH(x, z) {
      /* inverse-distance blend of the nearest deck vertices, so stones follow the slope */
      var kx = Math.floor(x * 2), kz = Math.floor(z * 2), sw = 0, sy = 0;
      for (var a = -1; a <= 1; a++) for (var b2 = -1; b2 <= 1; b2++) {
        var arr = deck.get((kx + a) + ',' + (kz + b2)); if (!arr) continue;
        for (var q = 0; q < arr.length; q += 3) { var d2 = (arr[q] - x) * (arr[q] - x) + (arr[q + 2] - z) * (arr[q + 2] - z); if (d2 > 0.8) continue; var w = 1 / (d2 + 0.01); sw += w; sy += w * arr[q + 1]; }
      }
      return sw ? Math.max(sy / sw, hAt(x, z)) : hAt(x, z);
    }
    W.rH = rH;
    for (var cz = 1; cz < n - 1; cz++) for (var cx = 1; cx < n - 1; cx++) {
      var idx = cz * n + cx; if (!road[idx]) continue;
      var x = -W.half + cx * W.cell + W.cell / 2, z = -W.half + cz * W.cell + W.cell / 2;
      if (!near(town, x, z, 18)) continue;
      var r = rngFrom(hashStr('road:' + cx + ':' + cz) ^ seed), g = gOf(x, z), i, j;
      var ex = road[idx + 1] || road[idx - 1], ez = road[idx + n] || road[idx - n];
      if (false && near(civic, x, z, 11)) {   /* cobbled patches retired: the player found the stone-heavy roads odd */
        /* cobbles: irregular set stones, each its own height and tone */
        for (i = 0; i < 9; i++) for (j = 0; j < 9; j++) {
          var sx = x - 1.9 + i * 0.46 + (r() - 0.5) * 0.05 + (j % 2) * 0.2, sz = z - 1.9 + j * 0.46 + (r() - 0.5) * 0.05;
          var ddx = sx - x, ddz = sz - z, adx = Math.abs(ddx), adz = Math.abs(ddz);
          /* only on the paving: the square itself, or the seam toward a joined neighbour */
          var onDeck = (adx <= 1.1 && adz <= 1.1) || (adx <= 1.1 && adz <= 1.95 && road[idx + (ddz > 0 ? n : -n)]) || (adz <= 1.1 && adx <= 1.95 && road[idx + (ddx > 0 ? 1 : -1)]);
          if (!onDeck || !placeOK(sx, sz, 0.2, null, { overRoad: true, anyOwner: true, slope: 9 })) { r(); r(); continue; }
          g.drapeStone(sx, sz, 0.21, 6, rH, 0.035 + r() * 0.015, pick(cobbleCols, r), r, r() * 6);
        }
        st.cobbles = (st.cobbles || 0) + 1;
      } else {
        /* faint, broken wheel ruts along the way the road runs (they stop at a road's end) */
        if (ex !== ez) {
          var fwd = ex ? (road[idx + 1] ? 1 : 0) : (road[idx + n] ? 1 : 0), back = ex ? (road[idx - 1] ? 1 : 0) : (road[idx - n] ? 1 : 0);
          var a0 = back ? -2 : -1.2, a1 = fwd ? 2 : 1.2, rutCol = lin(0x8C7253);
          [-0.55, 0.55].forEach(function (o) {
            for (var tt = a0; tt < a1 - 0.2;) {
              var len = Math.min(a1 - tt, 0.5 + r() * 0.9), mid = tt + len / 2, wob = (r() - 0.5) * 0.08;
              var ax = ex ? x + mid : x + o + wob, az = ex ? z + o + wob : z + mid;
              if (r() < 0.6) { g.tag = 3; if (ex) g.drapeStrip(ax - len / 2, az, ax + len / 2, az, 0.17, rH, 0.004, rutCol); else g.drapeStrip(ax, az - len / 2, ax, az + len / 2, 0.17, rH, 0.004, rutCol); g.tag = 0; }
              tt += len + r() * 0.35;
            }
          });
        }
        for (i = 0; i < Math.floor(r() * 2.2); i++) {
          var px = x + (r() - 0.5) * 2.2, pz = z + (r() - 0.5) * 2.2;
          g.drapeStone(px, pz, 0.05 + r() * 0.05, 5, rH, 0.025, pick(cobbleCols, r), r, r() * 6);
        }
      }
      /* verges: grass tufts and the odd stone where the road meets the grass */
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
        if (road[(cz + d[1]) * n + (cx + d[0])]) return;
        for (var k = 0; k < 4; k++) {
          var t = (r() - 0.5) * 3.6, vx = x + d[0] * (2.0 + r() * 0.35) + (d[1] ? t : 0), vz = z + d[1] * (2.0 + r() * 0.35) + (d[0] ? t : 0);
          if (!placeOK(vx, vz, 0.12, null, { anyOwner: true })) continue;
          var f = F(vx, hAt(vx, vz) - 0.03, vz, r() * 6);
          if (r() < 0.25) g.drapeStone(vx, vz, 0.1 + r() * 0.08, 6, hAt, 0.06 + r() * 0.05, pick(cobbleCols, r), r, r() * 6);
          else for (var b = 0; b < 4; b++) { var bx = (r() - 0.5) * 0.22, bz = (r() - 0.5) * 0.22; g.cyl(f, bx, 0, bz, 0.035, 0.0, 0.18 + r() * 0.2, 3, r() < 0.5 ? C.leaf : C.leafLight, C.leaf); }
        }
      });
    }
    /* stepping stones from each house door to the nearest road */
    list.forEach(function (R) {
      if (!HOMEY[R.type] || !R.hasDoor) { if (HOMEY[R.type]) st.pathNoDoor = (st.pathNoDoor || 0) + 1; return; }
      var s = toWorld(R, R.doorX, R.z1 + 1.6), best = null, bd = 1e9;
      for (var dz = -3; dz <= 3; dz++) for (var dx = -3; dx <= 3; dx++) {
        var ccx = Math.floor((s[0] + W.half) / W.cell) + dx, ccz = Math.floor((s[1] + W.half) / W.cell) + dz, ii = ccz * n + ccx;
        if (ccx < 0 || ccz < 0 || ccx >= n || ccz >= n || !road[ii]) continue;
        var rx = -W.half + ccx * W.cell + W.cell / 2, rz = -W.half + ccz * W.cell + W.cell / 2, dd = Math.hypot(rx - s[0], rz - s[1]);
        if (dd < bd) { bd = dd; best = [rx, rz]; }
      }
      if (!best || bd < 2.3 || bd > 11) { st.pathNoRoad = (st.pathNoRoad || 0) + 1; return; }
      var dirx = (best[0] - s[0]) / bd, dirz = (best[1] - s[1]) / bd, e = [best[0] - dirx * 2.35, best[1] - dirz * 2.35];
      /* start where the front stairs end: walk out from the door until the ground is free */
      var po = { yardOK: true, anyOwner: true }, L0 = Math.hypot(e[0] - s[0], e[1] - s[1]), t0 = 0;
      while (t0 < L0 - 1.0 && !placeOK(s[0] + dirx * t0, s[1] + dirz * t0, 0.15, R.id, po)) t0 += 0.25;
      s = [s[0] + dirx * t0, s[1] + dirz * t0];
      if (L0 - t0 < 1.0 || !segOK(s, e, R.id, po)) { st.pathBlocked = (st.pathBlocked || 0) + 1; return; }
      K.steps(gOf(s[0], s[1]), s, e, rngFrom(hashStr(R.id + ':path') ^ seed));
      claimSeg(s, e, 0.3);
      st.paths = (st.paths || 0) + 1;
    });
  }

  /* EMERGING STALLS — where homes gather near a road, a family opens a stall by the street.
   * One per ~4 homes in a neighbourhood, spaced apart, never on a road or a doorstep. */
  function stalls(gOf, list, seed, st) {
    var road = W.grid && W.grid.road; if (!road) return;
    var n = W.res, homes = list.filter(function (R) { return HOMEY[R.type]; }).sort(function (a, b) { return ((b.b && b.b.tier) || 0) - ((a.b && a.b.tier) || 0); }), placed = W.stallAt = [];
    var kinds = ['veg', 'bread', 'fish', 'pots', 'cloth', 'apples'];
    homes.forEach(function (R) {
      var hood = homes.filter(function (o) { return Math.hypot(o.x - R.x, o.z - R.z) < 22; }).length;
      var want = Math.min(6, Math.floor(homes.length / 4));
      if (hood < 3 || placed.length >= want) return;
      if (placed.some(function (p) { return Math.hypot(p[0] - R.x, p[1] - R.z) < 16; })) return;
      var r = rngFrom(hashStr(R.id + ':stall') ^ seed);
      if (r() < 0.35) return;
      /* the nearest roadside edge to this home */
      var cx0 = Math.floor((R.x + W.half) / W.cell), cz0 = Math.floor((R.z + W.half) / W.cell), best = null, bd = 1e9;
      for (var dz = -4; dz <= 4; dz++) for (var dx = -4; dx <= 4; dx++) {
        var cx = cx0 + dx, cz = cz0 + dz, idx = cz * n + cx;
        if (cx < 1 || cz < 1 || cx >= n - 1 || cz >= n - 1 || !road[idx]) continue;
        var x = -W.half + cx * W.cell + W.cell / 2, z = -W.half + cz * W.cell + W.cell / 2;
        [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
          if (road[(cz + d[1]) * n + (cx + d[0])] || deadEndSide(road, n, cx, cz, d)) return;
          for (var s = -1; s <= 1; s += 2) {
            var px = x + d[0] * (W.cell / 2 + 1.25) + (d[1] ? s * 0.9 : 0), pz = z + d[1] * (W.cell / 2 + 1.25) + (d[0] ? s * 0.9 : 0);
            var dd = Math.hypot(px - R.x, pz - R.z);
            if (dd < bd && dd < 14 && placeOK(px, pz, 1.25, null, { anyOwner: true, slope: 0.22 })) { bd = dd; best = [px, pz, Math.atan2(-d[0], -d[1])]; }
          }
        });
      }
      if (!best) return;
      var g = gOf(best[0], best[1]), f = onGround(best[0], best[1], best[2], 1.1);
      K.stall(g, f, kinds[(placed.length + Math.floor(r() * 6)) % kinds.length], r);
      (W.wornSpots || (W.wornSpots = [])).push([P(f, 0, 0, 1.3)[0], P(f, 0, 0, 1.3)[2], 1.3]);
      best.push(f.y);
      placed.push(best); claim(best[0], best[1], 1.5); solid(best[0], best[1], 0.95);
      st.stalls = (st.stalls || 0) + 1;
    });
    /* A MARKET SQUARE where stalls gather: the earth between them trodden into a little square,
     * bunting strung from stall to stall, a bench or two facing it, a lantern at its edge */
    var squares = 0;
    for (var i = 0; i < placed.length; i++) for (var j = i + 1; j < placed.length; j++) {
      var A = placed[i], B = placed[j], dAB = Math.hypot(A[0] - B[0], A[1] - B[1]);
      if (dAB > 16 || dAB < 3) continue;
      var mx = (A[0] + B[0]) / 2, mz = (A[1] + B[1]) / 2, r2 = rngFrom(hashStr('square:' + i + ':' + j) ^ seed), g2 = gOf(mx, mz);
      W.wornSpots.push([mx, mz, Math.min(4.2, dAB * 0.45 + 1.2)]);
      /* bunting from awning to awning */
      var ya = A[3] + 2.05, yb = B[3] + 2.05, pts = g2.rope([A[0], ya, A[1]], [B[0], yb, B[1]], 0.45, 0.012, C.rope, Math.max(8, Math.round(dAB * 1.3)));
      for (var q = 1; q < pts.length - 1; q++) {
        var p0 = pts[q], p1 = pts[q + 1], ddx = (p1[0] - p0[0]) * 0.42, ddz = (p1[2] - p0[2]) * 0.42;
        g2.clothCard([p0[0] - ddx, p0[1], p0[2] - ddz], [p0[0] + ddx, p0[1], p0[2] + ddz], [p0[0], p0[1] - 0.24, p0[2]], [p0[0], p0[1] - 0.24, p0[2]], q % 3 === 0 ? KINGDOM_COL[0] : C.cloth[q % C.cloth.length], 0.08);
      }
      /* benches facing the square, a lantern at its edge */
      var nb = 0;
      for (var k = 0; k < 8 && nb < 2; k++) {
        var a = r2() * 6.283, bd = 3.2 + r2() * 1.2, bx = mx + Math.cos(a) * bd, bz = mz + Math.sin(a) * bd;
        if (!placeOK(bx, bz, 0.6, null, { anyOwner: true, slope: 0.35 })) continue;
        K.bench(g2, F(bx, groundMin([[bx, bz], [bx + 0.4, bz], [bx - 0.4, bz]]) - 0.03, bz, Math.atan2(mx - bx, mz - bz)));
        claim(bx, bz, 0.7); solid(bx, bz, 0.45); nb++;
      }
      for (var k2 = 0; k2 < 6; k2++) {
        var a2 = r2() * 6.283, lx = mx + Math.cos(a2) * 4.4, lz = mz + Math.sin(a2) * 4.4;
        if (!placeOK(lx, lz, 0.3, null, { anyOwner: true, slope: 0.6 })) continue;
        K.lanternPost(g2, F(lx, groundMin([[lx, lz], [lx + 0.1, lz]]) - 0.05, lz, Math.atan2(mx - lx, mz - lz)), 2.1);
        claim(lx, lz, 0.4); solid(lx, lz, 0.12); break;
      }
      squares++;
    }
    st.squares = squares;
  }

  /* GROVES — mixed trees and shrubs on the open land around the homes: oaks, birches,
   * fruit trees and flowering shrubs, spaced apart, never on roads, plots or doorsteps */
  function groves(gOf, list, seed, st) {
    var planted = W.treesAt = [], cap = Math.min(80, Math.round(list.length * 1.4));
    list.forEach(function (R) {
      if (!HOMEY[R.type] && !/church|chapel|tavern|manor|townhall/.test(R.type)) return;
      var r = rngFrom(hashStr(R.id + ':grove') ^ seed), n = 1 + Math.floor(r() * 3);
      for (var k = 0; k < n * 3 && n > 0 && planted.length < cap; k++) {
        var a = r() * Math.PI * 2, d = 7 + r() * 7, x = R.x + Math.cos(a) * d, z = R.z + Math.sin(a) * d, q = r();
        var rad = q < 0.3 ? 1.2 : 0.8;
        if (planted.some(function (p) { return Math.hypot(p[0] - x, p[1] - z) < 4.2; })) continue;
        if (!placeOK(x, z, rad, null, { free: true, slope: 0.7 })) continue;
        var g = gOf(x, z), f = F(x, groundMin([[x, z], [x + 0.2, z], [x - 0.2, z], [x, z + 0.2], [x, z - 0.2]]) - 0.05, z, r() * 6.28), s = 0.85 + r() * 0.4;
        if (q < 0.3) K.tree(g, f, s, r);
        else if (q < 0.55) K.birch(g, f, s, r);
        else if (q < 0.75) K.fruitTree(g, f, s * 0.95, r);
        else K.shrub(g, f, 0.9 + r() * 0.5, r);
        planted.push([x, z, q]); claim(x, z, rad); solid(x, z, q < 0.75 ? 0.22 : 0.45); n--;
        st.trees = (st.trees || 0) + 1;
      }
    });
  }

  /* wildflowers and small bushes on the open grass around the homes */
  function meadow(gOf, list, seed, st) {
    list.forEach(function (R) {
      if (!HOMEY[R.type] && R.type !== 'church' && R.type !== 'chapel' && R.type !== 'tavern') return;
      var r = rngFrom(hashStr(R.id + ':meadow') ^ seed);
      for (var k = 0; k < 5; k++) {
        var a = r() * Math.PI * 2, d = 4.5 + r() * 5.5, x = R.x + Math.cos(a) * d, z = R.z + Math.sin(a) * d;
        if (!placeOK(x, z, 0.5, null, { free: true, slope: 0.6 })) continue;
        var g = gOf(x, z), f = F(x, hAt(x, z) - 0.03, z, r() * 6.28), q = r();
        if (q < 0.6) K.cottageFlowers(g, f, 0.7 + r() * 0.6, 0.5, r);
        else {
          K.shrub(g, f, 0.75 + r() * 0.2, r);
        }
        claim(x, z, 0.6);
        st.flowers = (st.flowers || 0) + 1;
      }
    });
  }

  /* a kingdom banner hanging from an iron arm on a house front */
  K.wallBanner = function (g, f, col) {        /* f on the wall face at arm height, +z out */
    g.box(f, 0, 0, 0.25, 0.05, 0.05, 0.5, C.iron);
    g.box(f, 0, -0.03, 0.02, 0.1, 0.12, 0.06, C.iron);
    g.box(f, 0, -0.06, 0.46, 0.5, 0.04, 0.04, C.timber);
    g.clothCard(P(f, -0.22, -0.06, 0.46), P(f, 0.22, -0.06, 0.46), P(f, 0.22, -0.78, 0.46), P(f, -0.22, -0.78, 0.46), col, 0.1, f.y - 0.06, 0.92);
    g.clothCard(P(f, -0.22, -0.78, 0.46), P(f, 0.22, -0.78, 0.46), P(f, 0, -0.98, 0.46), P(f, 0, -0.98, 0.46), col, 0.1, f.y - 0.06, 0.92);
    /* the charge is sewn on: a cloth patch that swings with the banner, not a plate in mid-air */
    g.clothCard(P(f, 0, -0.32, 0.47), P(f, 0.08, -0.42, 0.47), P(f, 0, -0.52, 0.47), P(f, -0.08, -0.42, 0.47), C.gold, 0.1, f.y - 0.06, 0.92);
  };

  /* ---------------------------------------------------------------------
   * spots around a building: against a wall (o ≈ 0.3) or a little out (o ≈ 1)
   * side: 'front' | 'back' | 'left' | 'right'; t: -1..1 along the wall
   * returns {x, z, yaw (facing out), wall: frame on the wall face}
   * ------------------------------------------------------------------- */
  function spot(R, side, t, o) {
    var lx, lz, yawOut;
    if (side === 'front') { lx = (R.x0 + R.x1) / 2 + t * (R.x1 - R.x0) / 2; lz = R.z1 + o; yawOut = 0; }
    else if (side === 'back') { lx = (R.x0 + R.x1) / 2 + t * (R.x1 - R.x0) / 2; lz = R.z0 - o; yawOut = Math.PI; }
    else if (side === 'left') { lz = (R.z0 + R.z1) / 2 + t * (R.z1 - R.z0) / 2; lx = R.x0 - o; yawOut = -Math.PI / 2; }
    else { lz = (R.z0 + R.z1) / 2 + t * (R.z1 - R.z0) / 2; lx = R.x1 + o; yawOut = Math.PI / 2; }
    var w = toWorld(R, lx, lz);
    return { x: w[0], z: w[1], yaw: R.yaw + yawOut, lx: lx, lz: lz };
  }
  /* try a list of spots, place the first that fits */
  function tryPlace(R, cands, rad, fn, o) {
    for (var i = 0; i < cands.length; i++) {
      var c = cands[i], s = spot(R, c[0], c[1], c[2]);
      if (R.hasDoor && c[0] === 'front' && Math.abs(s.lx - R.doorX) < 0.9 + rad) continue;     /* never in front of the door */
      var po = Object.assign({ slope: 0.3 }, c[0] === 'front' ? { yardOK: true } : {}, o || {});   /* props keep to gentle ground */
      if (!placeOK(s.x, s.z, rad, R.id, po)) continue;
      /* the seat (with its earth fill) is made only if the prop asks for it; posts ask for .post */
      (function (s, sr) { var y; Object.defineProperty(s, 'y', { get: function () { if (y === undefined) y = seat(s.x, s.z, sr); return y; } }); })(s, Math.max(0.2, rad * 0.8));
      s.post = groundMin([[s.x, s.z], [s.x + 0.12, s.z], [s.x - 0.12, s.z], [s.x, s.z + 0.12], [s.x, s.z - 0.12]]) - 0.05;
      fn(s);
      claim(s.x, s.z, rad); solid(s.x, s.z, Math.max(0.12, rad * 0.7));
      return true;
    }
    return false;
  }
  function shuffled(arr, r) { var a = arr.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)), t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  var SIDES = ['left', 'right', 'back'];
  function wallSpots(r, o) { var out = []; shuffled(SIDES, r).forEach(function (sd) { [-0.5, 0.45, 0, -0.85, 0.8].forEach(function (t) { out.push([sd, t, o]); }); }); return out; }
  function frontSpots(o) { return [['front', -0.62, o], ['front', 0.62, o], ['front', -0.9, o], ['front', 0.9, o]]; }

  /* ---------------------------------------------------------------------
   * THE HOMES — every house its own little story
   * ------------------------------------------------------------------- */
  var PERSONAS = ['gardener', 'woodsman', 'tidy', 'family', 'beekeeper'];
  function dressHome(g, R, r, st) {
    var who = pick(PERSONAS, r), n = 0;
    /* a house shows how well its street lives: a Cottage is plain, a Lofted house cared for,
     * a Fine house proud (the engine raises the tier from water, joy, faith, safety and quiet) */
    var tier = (R.b && R.b.tier) || 0, rich = [0.45, 1, 1.35][Math.min(2, tier)];
    if (W.celebrate && W.celebrate[R.id] > performance.now() && R.H > 1.2) {
      /* THE STREET CELEBRATES: a garland of little flags along the front eave */
      var ga = toWorld(R, R.x0 + 0.05, R.z1 + 0.22), gb2 = toWorld(R, R.x1 - 0.05, R.z1 + 0.22), gy = R.y + Math.min(R.H * 0.8, 1.55);
      var gpts = g.rope([ga[0], gy, ga[1]], [gb2[0], gy, gb2[1]], 0.25, 0.02, C.timber, 12);
      for (var gi = 1; gi < gpts.length - 1; gi++) {
        var q = gpts[gi], q2 = gpts[gi + 1], gdx = (q2[0] - q[0]) * 0.45, gdz = (q2[2] - q[2]) * 0.45, gcol = C.cloth[gi % C.cloth.length];
        g.clothCard([q[0] - gdx, q[1], q[2] - gdz], [q[0] + gdx, q[1], q[2] + gdz], [q[0], q[1] - 0.26, q[2]], [q[0], q[1] - 0.26, q[2]], gi % 3 === 0 ? KINGDOM_COL[R.kingdom % 2] : gcol, 0.08);
      }
      st.celebrations = (st.celebrations || 0) + 1;
    }
    function on(sp) { return F(sp.x, sp.y, sp.z, sp.yaw); }
    function pole(sp, dy) { return F(sp.x, sp.post, sp.z, sp.yaw + (dy || 0)); }
    /* HOUSES THAT DIFFER: a hood over the door on some */
    var porch = R.roofZ1 != null && R.roofZ1 > R.z1 + 0.85, hood = false;
    if (R.hasDoor && !porch && R.H > 1.5 && r() < [0.3, 0.5, 0.65][Math.min(2, tier)]) {
      var hw0 = toWorld(R, R.doorX, R.z1 + 0.01);
      K.doorHood(g, F(hw0[0], R.y, hw0[1], R.yaw), 0.52, Math.min(R.H - 0.15, 1.45), R.roofCol);
      hood = true; n++; st.hoods = (st.hoods || 0) + 1; (st.hoodAt || (st.hoodAt = [])).push(R.id);
    }
    /* the front: a lantern by the door, flowers either side */
    if (R.hasDoor && r() < 0.6 * rich + 0.1) {
      var side = r() < 0.5 ? -1 : 1, lx = clamp(R.doorX + side * (hood ? 0.8 : 0.62), R.x0 + 0.2, R.x1 - 0.2);
      var lw = toWorld(R, lx, R.z1 + 0.03);
      K.wallLantern(g, F(lw[0], R.y + Math.min(R.H, 1.75) - 0.1, lw[1], R.yaw));
      n++;
    }
    if (r() < 0.5 * rich + 0.2 && tryPlace(R, frontSpots(0.35), 0.45, function (s) { K.flowerBed(g, on(s), 0.9 + r() * 0.4, r); })) n++;
    if ((who === 'gardener' || who === 'tidy' || r() < 0.55 * rich) && tryPlace(R, frontSpots(0.35).reverse(), 0.45, function (s) { K.flowerBed(g, on(s), 0.8 + r() * 0.3, r); })) n++;
    /* a proud house sets potted shrubs either side of its door */
    if (tier >= 1 && R.hasDoor) [-1, 1].forEach(function (sd) {
      if (tier < 2 && sd > 0) return;
      var pw = toWorld(R, clamp(R.doorX + sd * 0.72, R.x0 + 0.25, R.x1 - 0.25), R.z1 + 0.32);
      if (placeOK(pw[0], pw[1], 0.18, R.id, { yardOK: true })) { K.pot(g, F(pw[0], seat(pw[0], pw[1], 0.2), pw[1], 0), r); claim(pw[0], pw[1], 0.25); solid(pw[0], pw[1], 0.16); n++; }
    });
    /* the front garden: a picket fence along the yard, a gap for the path, cottage flowers behind */
    if (R.hasDoor && r() < 0.55 * rich + 0.02) {
      var fz = R.z1 + 1.35, xa = R.x0 - 0.2, xb = R.x1 + 0.2, gap = 1.1;
      var fcol = pick([lin(0xEDE6D6), C.woodLight, C.wood, lin(0xE4D2B0)], r);
      [[xa, R.doorX - gap], [R.doorX + gap, xb]].forEach(function (s) {
        if (s[1] - s[0] < 0.6) return;
        var a = toWorld(R, s[0], fz), b = toWorld(R, s[1], fz);
        if (!segOK(a, b, R.id, { yardOK: true })) return;
        K.pickets(g, a, b, 0.58, fcol); solidSeg(a, b, 0.08);
        claimSeg(a, b, 0.22);
        var m = toWorld(R, (s[0] + s[1]) / 2, fz - 0.45);
        K.cottageFlowers(g, F(m[0], hAt(m[0], m[1]) - 0.03, m[1], R.yaw), s[1] - s[0] - 0.25, 0.4, r);
        n++;
      });
    }
    /* a kingdom banner on some house fronts, beside the door */
    if (r() < [0.04, 0.14, 0.3][Math.min(2, tier)] && R.H > 1.4) {
      var bx = clamp(R.doorX + (r() < 0.5 ? -1 : 1) * 1.1, R.x0 + 0.35, R.x1 - 0.35), bw = toWorld(R, bx, R.z1 + 0.02);
      K.wallBanner(g, F(bw[0], R.y + R.H - 0.15, bw[1], R.yaw), KINGDOM_COL[R.kingdom % 2]);
      n++;
    }
    if ((who === 'tidy' || r() < 0.45 * rich) && tryPlace(R, frontSpots(0.45), 0.6, function (s) { K.bench(g, F(s.x, s.y, s.z, s.yaw + Math.PI)); })) n++;
    if ((who === 'woodsman' || who === 'family' || who === 'gardener') && r() < 0.35 && tryPlace(R, wallSpots(r, 1.0), 0.75, function (s) { K.handcart(g, F(s.x, s.y, s.z, s.yaw + Math.PI / 2), who === 'woodsman' ? 'wood' : who === 'gardener' ? 'veg' : 'sacks', r); st.handcarts = (st.handcarts || 0) + 1; })) n++;
    /* the walls: ivy, a log store, a rain barrel, a ladder */
    if ((who === 'gardener' || r() < 0.7)) {
      var sd = pick(['left', 'right'], r), s = spot(R, sd, (r() - 0.5) * 0.6, 0.0);
      K.ivy(g, F(s.x, R.y - 0.05, s.z, s.yaw), 1.1 + r() * 0.8, Math.max(0.8, R.H - 0.1), r);
      n++;
    }
    if ((who === 'woodsman' || r() < 0.6) && tryPlace(R, wallSpots(r, 0.05), 0.55, function (s) { K.woodStore(g, on(s), 1.1 + r() * 0.4, r); })) n++;
    if (r() < 0.75 && tryPlace(R, wallSpots(r, 0.3), 0.35, function (s) { K.rainBarrel(g, on(s)); })) n++;
    if (r() < 0.2 && tryPlace(R, wallSpots(r, 0.05), 0.4, function (s) { K.ladder(g, pole(s), Math.max(1.2, R.H - 0.1)); })) n++;
    /* the back: a herb garden, hens, beehives, a cart */
    var back = [['back', 0, 1.3], ['back', -0.5, 1.3], ['back', 0.5, 1.3], ['left', 0, 1.3], ['right', 0, 1.3]];
    if ((who === 'gardener' || who === 'family' || r() < 0.5) && tryPlace(R, back, 0.9, function (s) { K.herbGarden(g, on(s), 1.5, 1.0, r); })) n++;
    if ((who === 'family' || r() < 0.4) && tryPlace(R, back, 0.8, function (s) { K.coop(g, F(s.x, s.y, s.z, s.yaw + Math.PI), r); })) n++;
    if ((who === 'beekeeper' || r() < 0.12) && tryPlace(R, back, 0.8, function (s) { K.beehives(g, on(s), 2 + Math.floor(r() * 2)); })) n++;
    if (who === 'woodsman' && tryPlace(R, back, 0.9, function (s) { K.cart(g, F(s.x, s.y, s.z, s.yaw + Math.PI / 2), 'logs', r); })) n++;
    st.homeDetails += n;
  }

  /* ---------------------------------------------------------------------
   * THE WORK — every structure shows its trade
   * ------------------------------------------------------------------- */
  function dressWork(g, R, r, st) {
    var t = R.type, n = 0, kc = KINGDOM_COL[R.kingdom % 2];
    function on(s, dy) { return F(s.x, s.y, s.z, s.yaw + (dy || 0)); }
    function pole(s, dy) { return F(s.x, s.post, s.z, s.yaw + (dy || 0)); }   /* posts, poles and ladders go into the ground */
    function out(rad, fn, list) { if (tryPlace(R, list || wallSpots(r, 1.0), rad, fn)) n++; }
    function wall(rad, fn) { if (tryPlace(R, wallSpots(r, 0.3), rad, fn)) n++; }
    function front(rad, fn) { if (tryPlace(R, frontSpots(0.9), rad, fn)) n++; }
    function doorLamps() {
      if (!R.hasDoor) return;
      [-1, 1].forEach(function (sd) {
        var lx = clamp(R.doorX + sd * 0.75, R.x0 + 0.2, R.x1 - 0.2), w = toWorld(R, lx, R.z1 + 0.03);
        K.wallLantern(g, F(w[0], R.y + Math.min(R.H, 2.0) - 0.1, w[1], R.yaw));
      });
      n++;
    }
    /* the trade's sign hung beside the door, where the street can see it */
    var EMBLEM = { bakery: 'bread', blacksmith: 'anvil', tavern: 'tankard', fishing_hut: 'fish', woodcutter: 'axe', sawmill: 'axe', granary: 'sheaf', mill: 'sheaf', windmill: 'sheaf', warehouse: 'crate', market: 'crate' };
    if (EMBLEM[t] && R.H > 1.6) safe(function () {
      var dx0 = R.hasDoor ? R.doorX : (R.x0 + R.x1) / 2;
      var sides = r() < 0.5 ? [-1, 1] : [1, -1];
      for (var si = 0; si < 2; si++) {
        var lx = clamp(dx0 + sides[si] * 1.25, R.x0 + 0.3, R.x1 - 0.3);
        var w = toWorld(R, lx, R.z1 + 0.02), y = R.y + Math.min(R.H - 0.2, 2.15), sp = toWorld(R, lx, R.z1 + 0.62);
        if (Math.abs(lx - dx0) < 0.9) continue;                                 /* a narrow front: no room beside the door */
        K.tradeSign(g, F(w[0], y, w[1], R.yaw), EMBLEM[t]); st.signs = (st.signs || 0) + 1; (st.signAt || (st.signAt = [])).push([w[0], y, w[1], R.yaw, t]); n++;
        break;
      }
    });
    if ((t === 'granary' || t === 'warehouse' || t === 'stockpile' || t === 'mill') && r() < 0.75) out(1.5, function (s) { K.wagon(g, on(s, Math.PI / 2), pick(['barrels', 'crates', 'hay'], r), r); st.wagons = (st.wagons || 0) + 1; });
    if (t === 'farm' && r() < 0.6) out(0.85, function (s) { K.coop(g, on(s, Math.PI), r); st.farmCoops = (st.farmCoops || 0) + 1; });
    if ((t === 'farm' || t === 'woodcutter') && r() < 0.55) out(0.75, function (s) { K.handcart(g, on(s, Math.PI / 2), t === 'farm' ? 'veg' : 'wood', r); st.handcarts = (st.handcarts || 0) + 1; });
    switch (t) {
      case 'blacksmith':
        out(0.7, function (s) { K.forge(g, on(s, Math.PI)); });
        out(0.45, function (s) { K.anvil(g, on(s)); });
        wall(0.7, function (s) { K.rack(g, on(s), 'tools', r); });
        wall(0.4, function (s) { K.barrel(g, on(s), 0, 0, 1); });
        break;
      case 'bakery':
        /* the day's bake set out on a trestle table by the door, baskets beneath */
        front(0.7, function (s) {
          var f2 = on(s); g.box(f2, 0, 0.66, 0, 1.2, 0.05, 0.55, C.woodLight, C.woodLight);
          [-1, 1].forEach(function (sd) { g.beam(P(f2, sd * 0.45, 0.66, -0.2), P(f2, sd * 0.5, 0, 0.22), 0.05, C.timber); g.beam(P(f2, sd * 0.45, 0.66, 0.2), P(f2, sd * 0.5, 0, -0.22), 0.05, C.timber); });
          for (var bi = 0; bi < 6; bi++) g.blob(f2, -0.42 + (bi % 3) * 0.42, 0.75, (bi < 3 ? -0.12 : 0.13), 0.13, 0.07, 0.08, bi % 2 ? C.bread : shade(C.bread, 0.82), 0.12);
          K.basket(g, f2, 0.32, 0, 0.05, 0.16, C.bread, r);
          (W.wornSpots || (W.wornSpots = [])).push([P(f2, 0, 0, 0.9)[0], P(f2, 0, 0, 0.9)[2], 1.0]);
        });
        out(0.8, function (s) { K.cart(g, on(s, Math.PI / 2), 'bread', r); });
        wall(0.5, function (s) { K.sacks(g, on(s), 5, r); });
        wall(0.6, function (s) { K.woodStore(g, on(s), 1.2, r); });
        doorLamps();
        break;
      case 'tavern':
        out(1.0, function (s) { K.table(g, on(s), r); }, frontSpots(1.4).concat(wallSpots(r, 1.3)));
        out(1.0, function (s) { K.table(g, on(s, 0.3), r); }, frontSpots(1.4).concat(wallSpots(r, 1.3)));
        wall(0.6, function (s) { var f = on(s); K.barrel(g, f, -0.3, 0, 1); K.barrel(g, f, 0.3, 0, 1); K.barrel(g, F(f.x, f.y + 0.6, f.z, f.yaw), 0, 0, 0.95); });
        doorLamps();
        break;
      case 'sawmill': case 'woodcutter':
        out(1.0, function (s) { K.logPile(g, on(s, Math.PI / 2), 6 + Math.floor(r() * 4), 2.0); });
        out(0.9, function (s) { K.sawhorse(g, on(s)); });
        out(0.9, function (s) { K.planks(g, on(s, Math.PI / 2)); });
        break;
      case 'granary': case 'stockpile': case 'warehouse':
        wall(0.6, function (s) { K.sacks(g, on(s), 6, r); });
        wall(0.5, function (s) { var f = on(s); K.crate(g, f, -0.3, 0, 0.5, 0.2); K.crate(g, f, 0.32, 0.05, 0.45, -0.3); K.crate(g, F(f.x, f.y + 0.5, f.z, f.yaw), -0.25, 0, 0.42, 0.5); });
        out(0.9, function (s) { K.cart(g, on(s, Math.PI / 2), r() < 0.5 ? 'sacks' : 'hay', r); });
        wall(0.4, function (s) { K.barrel(g, on(s), 0, 0, 1); });
        break;
      case 'barracks':
        out(0.6, function (s) { K.dummy(g, pole(s)); });
        out(0.6, function (s) { K.dummy(g, on(s, 0.5)); });
        out(0.8, function (s) { K.target(g, pole(s)); });
        wall(0.8, function (s) { K.rack(g, on(s), 'spears', r, kc); });
        front(0.4, function (s) { K.banner(g, pole(s), 2.6, kc, r); });
        break;
      case 'church': case 'chapel':
        out(1.4, function (s) { K.graves(g, on(s), 4 + Math.floor(r() * 3), r); }, [['back', 0, 1.8], ['left', 0, 1.8], ['right', 0, 1.8]]);
        out(1.4, function (s) { K.tree(g, on(s), 0.9, r); }, [['left', -0.4, 2.0], ['right', 0.4, 2.0], ['back', 0.6, 2.0]]);
        if (tryPlace(R, frontSpots(0.4), 0.45, function (s) { K.flowerBed(g, on(s), 1.2, r); })) n++;
        if (tryPlace(R, frontSpots(0.4).reverse(), 0.45, function (s) { K.flowerBed(g, on(s), 1.2, r); })) n++;
        doorLamps();
        break;
      case 'townhall': case 'manor':
        front(0.4, function (s) { K.banner(g, pole(s), 3.0, kc, r); });
        front(0.4, function (s) { K.banner(g, pole(s), 3.0, kc, r); });
        if (tryPlace(R, frontSpots(0.4), 0.45, function (s) { K.flowerBed(g, on(s), 1.3, r); })) n++;
        wall(0.6, function (s) { K.bench(g, F(s.x, s.y, s.z, s.yaw + Math.PI)); });
        doorLamps();
        break;
      case 'market':
        out(0.5, function (s) { var f = on(s); K.crate(g, f, 0, 0, 0.45, 0.3); K.barrel(g, f, 0.5, 0.1, 0.9); });
        out(0.5, function (s) { K.lanternPost(g, pole(s)); });
        out(0.5, function (s) { K.lanternPost(g, pole(s)); });
        out(0.8, function (s) { K.cart(g, on(s, 1.2), 'hay', r); });
        break;
      case 'well':
        out(0.6, function (s) { K.trough(g, on(s)); }, wallSpots(r, 0.9));
        out(0.5, function (s) { K.bench(g, on(s, Math.PI)); }, wallSpots(r, 1.0));
        break;
      case 'watchtower':
        out(0.5, function (s) { K.hay(g, on(s), 0, 0); });
        out(0.4, function (s) { K.torch(g, pole(s), 1.6); });
        out(0.4, function (s) { K.banner(g, pole(s), 2.4, kc, r); });
        break;
      case 'farm': case 'orchard':
        out(0.5, function (s) { K.scarecrow(g, pole(s), r); st.scarecrows = (st.scarecrows || 0) + 1; });
        if (r() < 0.6) out(1.0, function (s) { K.haystack(g, on(s), r); });
        else out(0.9, function (s) { K.stooks(g, on(s, Math.PI / 2), 2 + Math.floor(r() * 2), r); });
        out(0.5, function (s) { var f = on(s); K.hay(g, f, 0, 0); K.hay(g, f, 0.75, 0.1); });
        out(0.8, function (s) { K.cart(g, on(s, 0.8), 'hay', r); });
        out(0.6, function (s) { K.trough(g, on(s)); });
        break;
      case 'fishing_hut': case 'shipyard':
        out(0.8, function (s) { K.rack(g, on(s), 'nets', r); });
        out(0.8, function (s) { K.rack(g, on(s), 'fish', r); });
        wall(0.4, function (s) { var f = on(s); K.barrel(g, f, 0, 0, 1); K.barrel(g, f, 0.55, 0.1, 0.9); });
        break;
      case 'quarry': case 'stonecutter': case 'coal_mine': case 'iron_mine': case 'gold_mine':
        out(0.9, function (s) { K.oreCart(g, on(s, Math.PI / 2), r); });
        out(0.7, function (s) { K.stones(g, on(s), 5, r); });
        out(0.6, function (s) { K.rack(g, on(s), 'tools', r); });
        out(0.4, function (s) { K.torch(g, pole(s), 1.5); });
        break;
      case 'castle':
        front(0.4, function (s) { K.torch(g, pole(s), 1.9); });
        front(0.4, function (s) { K.torch(g, pole(s), 1.9); });
        out(0.6, function (s) { K.dummy(g, pole(s)); });
        out(0.6, function (s) { var f = on(s); K.crate(g, f, 0, 0, 0.5, 0.2); K.crate(g, f, 0.55, 0.1, 0.45, -0.2); K.barrel(g, f, -0.5, 0.2, 1); });
        out(0.8, function (s) { K.rack(g, on(s), 'spears', r, kc); });
        break;
      default:
        if (r() < 0.6) wall(0.4, function (s) { K.barrel(g, on(s), 0, 0, 1); });
        if (r() < 0.5) wall(0.5, function (s) { K.crate(g, on(s), 0, 0, 0.5, 0.2); });
    }
    st.workDetails += n;
  }

  /* ---------------------------------------------------------------------
   * BUILD — read the town, draw it, hand it to the GPU
   * ------------------------------------------------------------------- */
  function recoverThree() {
    if (S.T) return S.T;
    var scene = S.engine.scene, mesh = null;
    scene.traverse(function (o) {
      if (!mesh && o.isMesh && o.type === 'Mesh' && o.geometry && o.geometry.attributes && o.geometry.attributes.position
        && o.geometry.attributes.position.array instanceof Float32Array) mesh = o;
    });
    if (!mesh) return null;
    S.T = { Mesh: mesh.constructor, BufferGeometry: mesh.geometry.constructor, BufferAttribute: mesh.geometry.attributes.position.constructor, Group: S.br.group.constructor };
    return S.T;
  }
  function toMesh(gb) {
    var T = S.T, geo = new T.BufferGeometry();
    geo.setIndex(null);
    Object.keys(geo.attributes).forEach(function (k) { geo.deleteAttribute(k); });
    geo.clearGroups();
    var n = gb.p.length / 3;
    geo.setAttribute('position', new T.BufferAttribute(new Float32Array(gb.p), 3));
    geo.setAttribute('normal', new T.BufferAttribute(new Float32Array(gb.n), 3));
    geo.setAttribute('color', new T.BufferAttribute(new Float32Array(gb.c), 3));
    geo.setAttribute('tcFinishTag', new T.BufferAttribute(gb.tg && gb.tg.length === n ? new Float32Array(gb.tg) : new Float32Array(n), 1));
    geo.computeBoundingSphere();
    geo.computeBoundingBox();
    var mat = S.br.sharedMat;
    if (gb.sw && gb.sw.length === n) { geo.setAttribute('aSway', new T.BufferAttribute(new Float32Array(gb.sw), 1)); mat = foliageMat(); }
    var m = new T.Mesh(geo, mat);
    m.name = 'tc_village';
    m.castShadow = true; m.receiveShadow = true;
    m.matrixAutoUpdate = false; m.updateMatrix();
    return m;
  }
  /* the foliage material: the shared look without the building finishes (like the engine's own
   * trees), plus the engine's wind - phase from world position, sway growing with height */
  var WIND = { value: 0 };
  function foliageMat() {
    if (S.foliage && S.foliageSrc === S.br.sharedMat) return S.foliage;
    var m = S.br.sharedMat.clone();
    m.onBeforeCompile = function (sh) {
      sh.uniforms.uWindTime = WIND;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aSway;\nuniform float uWindTime;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat swayPh = uWindTime * 2.15 + position.x * 0.13 + position.z * 0.17;\ntransformed.x += sin(swayPh) * aSway;\ntransformed.z += cos(swayPh * 0.83) * aSway * 0.6;');
    };
    m.customProgramCacheKey = function () { return 'tc-village-foliage'; };
    S.foliage = m; S.foliageSrc = S.br.sharedMat;
    return m;
  }
  function clear() {
    S.meshes.forEach(function (m) { safe(function () { m.parent && m.parent.remove(m); m.geometry.dispose(); if (m.name === 'tc_village_pools') m.material.dispose(); }); });
    S.meshes = [];
    safe(lifeClear);
  }

  /* ---------------------------------------------------------------------
   * THE LIVING TOWN — hens that wander and peck around their coops, and
   * horse carts that roll along the roads between buildings, wheels turning.
   * One instanced mesh for all hens, three small meshes per cart; animated
   * only while the camera is near, paused when the tab is hidden.
   * ------------------------------------------------------------------- */
  var LIFE = { ok: false, spawn: [], hens: [], im: null, carts: [], group: null, dummy: null, last: 0, IM: null };
  function lifeClear() {
    if (LIFE.dogs && LIFE.dogs.length) LIFE.savedDogs = LIFE.dogs.map(function (d) { return { x: d.x, z: d.z, yaw: d.yaw, state: d.state, t: d.t, tx: d.tx, tz: d.tz, pose: d.pose }; });
    if (LIFE.cats && LIFE.cats.length) LIFE.savedCats = LIFE.cats.map(function (c) { return { x: c.x, z: c.z, yaw: c.yaw, state: c.state, t: c.t, tx: c.tx, tz: c.tz, tyaw: c.tyaw }; });
    if (LIFE.carts && LIFE.carts.length) LIFE.saved = LIFE.carts.map(function (c) { return { hx: c.hx, hz: c.hz, hyaw: c.hyaw, ax: c.ax, az: c.az, load: c.load, lastKind: c.lastKind, wait: c.wait }; });
    if (LIFE.sheep && LIFE.sheep.length) LIFE.savedSheep = LIFE.sheep.map(function (s) { return { x: s.x, z: s.z, yaw: s.yaw, state: s.state, t: s.t }; });
    LIFE.sheep = []; LIFE.pastures = [];
    if (LIFE.group && LIFE.group.parent) LIFE.group.parent.remove(LIFE.group);
    if (LIFE.group) LIFE.group.traverse(function (o) { if (o.isMesh && o.geometry && !o.userData.shared) o.geometry.dispose(); });
    LIFE.group = null; LIFE.im = null; LIFE.hens = []; LIFE.carts = []; LIFE.dogs = []; LIFE.cats = []; LIFE.flies = []; LIFE.bees = []; LIFE.flyIM = LIFE.flyIM2 = LIFE.beeIM = null; LIFE.keepers = []; LIFE.imBird = LIFE.imWing = null; LIFE.birds = []; LIFE.flocks = [];
  }
  function lifeFindIM() {
    if (LIFE.IM) return LIFE.IM;
    safe(function () { window.__engine.scene.traverse(function (o) { if (!LIFE.IM && o.isInstancedMesh) LIFE.IM = o.constructor; }); });
    return LIFE.IM;
  }
  function geoOf(g) { var m = toMesh(g), geo = m.geometry; return geo; }
  /* breadth-first route along road cells from a to b (cell indices) */
  function roadRoute(a, b) {
    var road = W.grid.road, n = W.res, prev = new Map(), q = [a], h = 0; prev.set(a, -1);
    while (h < q.length) {
      var c = q[h++]; if (c === b) break;
      var cx = c % n, cz = (c - cx) / n;
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
        var x = cx + d[0], z = cz + d[1], k = z * n + x;
        if (x < 0 || z < 0 || x >= n || z >= n || !road[k] || prev.has(k)) return;
        prev.set(k, c); q.push(k);
      });
    }
    if (!prev.has(b)) return null;
    var path = [], k2 = b; while (k2 !== -1) { path.push(k2); k2 = prev.get(k2); }
    return path.reverse();
  }
  function lifeSetup(list, seed) {
    lifeClear();
    var T = S.T, IM = lifeFindIM(); if (!T) return;
    LIFE.group = new T.Group(); LIFE.group.name = 'tc_village_life'; S.group.add(LIFE.group);
    if (!LIFE.dummy) LIFE.dummy = new T.Group();
    /* animals get a plain copy of the shared material: no plank grain or plaster on a horse */
    if (!LIFE.plain || LIFE.plainSrc !== S.br.sharedMat) { LIFE.plain = S.br.sharedMat.clone(); LIFE.plain.onBeforeCompile = function () {}; LIFE.plain.customProgramCacheKey = function () { return 'tc-village-plain'; }; LIFE.plainSrc = S.br.sharedMat; }
    var r = rngFrom(seed ^ 0x11fe);
    /* hens */
    if (IM && LIFE.spawn.length) {
      var hg = new G(); K.hen(hg, F(0, 0, 0, 0));
      var im = new IM(geoOf(hg), LIFE.plain, LIFE.spawn.length);
      im.name = 'tc_village_hens'; im.castShadow = true; im.frustumCulled = false;
      LIFE.group.add(im); LIFE.im = im;
      LIFE.hens = LIFE.spawn.map(function (s) {
        /* the spots this hen may walk to: open ground clear of walls, stairs, fences and the coop */
        var spots = [], hr = rngFrom(hashStr(s.x.toFixed(2) + ':' + s.z.toFixed(2)));
        for (var k = 0; k < 14 && spots.length < 6; k++) {
          var a = hr() * 6.283, d = 0.3 + hr() * 1.1, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d;
          if (placeOK(x, z, 0.12, null, { anyOwner: true }) && segOK([s.x, s.z], [x, z], null, { anyOwner: true })) spots.push([x, z]);
        }
        return { hx: s.x, hz: s.z, x: s.x, z: s.z, yaw: s.seed * 6.28, tx: s.x, tz: s.z, mode: 1, t: s.seed * 3, ph: s.seed * 10, spots: spots };
      });
      LIFE.hens.forEach(function (h, i) { LIFE.dummy.position.set(h.x, hAt(h.x, h.z) - 0.02, h.z); LIFE.dummy.rotation.set(0, h.yaw, 0); LIFE.dummy.updateMatrix(); im.setMatrixAt(i, LIFE.dummy.matrix); });
      im.instanceMatrix.needsUpdate = true;
    }
    /* carts: as the town grows, a few carts run errands on its roads (and keep their place
     * when the town is rebuilt around them) */
    var road = W.grid && W.grid.road; if (!road) return;
    var want = Math.min(3, Math.floor(list.length / 9));
    W.cartBlock = safe(cartBlockedCells, null);
    cartStops(list);
    var saved = LIFE.saved || []; LIFE.saved = null;
    if (!want || LIFE.stops.length < 2) return;
    for (var ci = 0; ci < want; ci++) {
      var c = makeCart(T, r), sv = saved[ci];
      if (sv && roadNear(sv.hx, sv.hz, 1.5) >= 0 && roadBfs(roadNear(sv.hx, sv.hz, 1.5)).dist.size >= 3) {
        c.hx = sv.hx; c.hz = sv.hz; c.hyaw = sv.hyaw; c.ax = sv.ax; c.az = sv.az; c.load = sv.load; c.wait = sv.wait > 0 ? sv.wait : 0.4;
        c.lastKind = sv.lastKind;
      } else {
        var st0 = spawnStop(r); if (!st0) break;
        var cc = cellCenter(st0.cell), nb = roadNeighbour(st0.cell);
        c.hx = cc[0]; c.hz = cc[1]; c.hyaw = nb ? Math.atan2(-(nb[1] - cc[1]), nb[0] - cc[0]) : r() * 6.28;
        c.ax = c.hx - Math.cos(c.hyaw) * 2.7; c.az = c.hz + Math.sin(c.hyaw) * 2.7;
        c.load = st0.kind === 'source' ? st0.load : null; c.wait = 1 + r() * 4;
      }
      setLoad(c, c.load);
      LIFE.carts.push(c);
    }
  }

  /* ---- THE CARTER'S BRAIN -------------------------------------------------------------- */
  /* ROAD CELLS A CART MUST NOT USE: stairs or a building's foot reaching onto the paving, a
   * boulder or ore vein beside it, or any solid thing (a prop, a wall) in the lane */
  function cartBlockedCells() {
    var road = W.grid.road, n = W.res, out = new Set(), why = ''; W.cartWhy = {};
    var deps = safe(function () { return window.__engine.world.deposits; }, null) || [];
    function bad(x, z) {
      var arr = W.nogo && W.nogo.get(cellIdx(x, z));
      if (arr) for (var k = 0; k < arr.length; k++) { var q = arr[k]; if (q.kind === 'air' || q.kind === 'yard') continue; if (x > q.x0 - 0.35 && x < q.x1 + 0.35 && z > q.z0 - 0.35 && z < q.z1 + 0.35) { why = 'bld:' + q.kind; return true; } }
      for (var i = 0; i < deps.length; i++) { var d = deps[i]; if (!d || !d.position || d.amount <= 0) continue; if (Math.hypot(d.position.x - x, d.position.z - z) < (d.radius || 3) * 0.7 + 0.6) { why = 'rock'; return true; } }
      var ch = safe(function () { return S.sim.circleHit(x, z, 0.45); }, null); if (ch) why = 'col:' + ch.buildingId; return !!ch;
    }
    for (var k = 0; k < road.length; k++) {
      if (!road[k]) continue;
      var c = cellCenter(k), pts = [[0, 0], [0.7, 0], [-0.7, 0], [0, 0.7], [0, -0.7]], o = [1, -1, n, -n];
      for (var j = 0; j < 4; j++) if (road[k + o[j]]) { var cc = cellCenter(k + o[j]); pts.push([(cc[0] - c[0]) * 0.5, (cc[1] - c[1]) * 0.5]); }
      if (pts.some(function (q) { return bad(c[0] + q[0], c[1] + q[1]); })) { out.add(k); W.cartWhy[k] = why; }
    }
    return out;
  }
  function cellCenter(k) { var n = W.res, cx = k % n, cz = (k - cx) / n; return [-W.half + cx * W.cell + W.cell / 2, -W.half + cz * W.cell + W.cell / 2]; }
  function roadNear(x, z, maxD) {
    var road = W.grid.road, n = W.res, cx0 = Math.floor((x + W.half) / W.cell), cz0 = Math.floor((z + W.half) / W.cell), best = -1, bd = 1e9;
    for (var dz = -2; dz <= 2; dz++) for (var dx = -2; dx <= 2; dx++) {
      var cx = cx0 + dx, cz = cz0 + dz, k = cz * n + cx; if (cx < 0 || cz < 0 || cx >= n || cz >= n || !road[k] || (W.cartBlock && W.cartBlock.has(k))) continue;
      var c = cellCenter(k), d = Math.hypot(c[0] - x, c[1] - z); if (d < bd) { bd = d; best = k; }
    }
    return bd <= maxD * W.cell ? best : -1;
  }
  function roadNeighbour(k) {
    var road = W.grid.road, n = W.res, o = [1, -1, n, -n];
    for (var i = 0; i < 4; i++) if (road[k + o[i]]) return cellCenter(k + o[i]);
    return null;
  }
  /* where a cart can call: beside a farm or a mill to load, a store to unload, a house to visit */
  var CART_SOURCE = { farm: 'hay', orchard: 'sacks', sawmill: 'logs', woodcutter: 'logs', lumber_camp: 'logs', quarry: 'ore', mine: 'ore', bakery: 'bread', mill: 'sacks', windmill: 'sacks' };
  var CART_STORE = { warehouse: 1, stockpile: 1, granary: 1, market: 1, storehouse: 1 };
  function cartStops(list) {
    var road = W.grid.road, n = W.res; LIFE.stops = [];
    var seen = {};
    list.forEach(function (R) {
      var kind = CART_SOURCE[R.type] ? 'source' : CART_STORE[R.type] ? 'store' : (HOMEY[R.type] || /tavern|townhall|blacksmith|church|chapel/.test(R.type)) ? 'visit' : null;
      if (!kind) return;
      var cx0 = Math.floor((R.x + W.half) / W.cell), cz0 = Math.floor((R.z + W.half) / W.cell), best = -1, bd = 1e9;
      for (var dz = -3; dz <= 3; dz++) for (var dx = -3; dx <= 3; dx++) { var k = (cz0 + dz) * n + cx0 + dx; if (road[k] && !(W.cartBlock && W.cartBlock.has(k)) && Math.abs(dx) + Math.abs(dz) < bd) { bd = Math.abs(dx) + Math.abs(dz); best = k; } }
      if (best < 0 || seen[best + kind]) return;
      seen[best + kind] = 1;
      LIFE.stops.push({ cell: best, kind: kind, load: CART_SOURCE[R.type] || null, type: R.type });
    });
  }
  function roadBfs(start) {
    var road = W.grid.road, n = W.res, prev = new Map(), dist = new Map(), q = [start], h = 0; prev.set(start, -1); dist.set(start, 0);
    while (h < q.length) {
      var c = q[h++], cx = c % n, cz = (c - cx) / n;
      for (var d = 0; d < 4; d++) {
        var x = cx + (d === 0 ? 1 : d === 1 ? -1 : 0), z = cz + (d === 2 ? 1 : d === 3 ? -1 : 0), k = z * n + x;
        if (x < 0 || z < 0 || x >= n || z >= n || !road[k] || prev.has(k) || (W.cartBlock && W.cartBlock.has(k))) continue;
        prev.set(k, c); dist.set(k, dist.get(c) + 1); q.push(k);
      }
    }
    return { prev: prev, dist: dist };
  }
  /* the errand: loaded -> a store to unload; empty -> a farm, mill or bakery to load; else a visit */
  function pickErrand(c, bfs) {
    /* a stop another cart is bound for, or standing at, is taken */
    function taken(cell) {
      var cc = cellCenter(cell);
      return LIFE.carts.some(function (o) { return o !== c && ((o.dest && o.dest.cell === cell && o.path) || Math.hypot(o.hx - cc[0], o.hz - cc[1]) < 3.5); });
    }
    var reach = LIFE.stops.filter(function (s) { return bfs.dist.has(s.cell) && bfs.dist.get(s.cell) >= 2 && !taken(s.cell); });
    if (!reach.length) {
      /* nowhere to call on this stretch: drive to the far end of the road and see what's there */
      var farK = -1, farD = 0; bfs.dist.forEach(function (d, k) { if (d > farD && !taken(k)) { farD = d; farK = k; } });
      return farD >= 2 ? { cell: farK, kind: 'roam', load: null, type: 'road' } : null;
    }
    var want = reach.filter(function (s) { return c.load ? s.kind === 'store' : s.kind === 'source'; });
    if (!want.length) want = reach.filter(function (s) { return s.kind !== c.lastKind; });
    if (!want.length) want = reach;
    /* nearer calls are likelier, but not always */
    want.sort(function (a, b) { return bfs.dist.get(a.cell) - bfs.dist.get(b.cell); });
    return want[Math.floor(Math.pow(Math.random(), 1.6) * want.length)];
  }
  /* a turning loop for a dead end: out along a tangent, round a circle, back along the other */
  function teardrop(P0, h, R) {
    var D = R * 1.75, a = Math.asin(R / D), Lt = Math.sqrt(D * D - R * R), out = [];
    function rot(v, ang) { var c = Math.cos(ang), s = Math.sin(ang); return [v[0] * c - v[1] * s, v[0] * s + v[1] * c]; }
    var C0 = [P0[0] + h[0] * D, P0[1] + h[1] * D], d1 = rot(h, a), d2 = rot(h, -a);
    var T1 = [P0[0] + d1[0] * Lt, P0[1] + d1[1] * Lt], T2 = [P0[0] + d2[0] * Lt, P0[1] + d2[1] * Lt];
    var th1 = Math.atan2(T1[1] - C0[1], T1[0] - C0[0]), th2 = Math.atan2(T2[1] - C0[1], T2[0] - C0[0]), thF = Math.atan2(h[1], h[0]);
    function between(a0, sweep, x) { var d = ((x - a0) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI); return sweep > 0 ? d <= sweep : (2 * Math.PI - d) <= -sweep || d === 0; }
    var sw = ((th2 - th1) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
    if (!between(th1, sw, thF)) sw = sw - 2 * Math.PI;
    out.push(T1);
    for (var i = 1; i < 14; i++) { var th = th1 + sw * i / 14; out.push([C0[0] + Math.cos(th) * R, C0[1] + Math.sin(th) * R]); }
    out.push(T2); out.push([P0[0], P0[1]]);
    return out;
  }
  /* round every corner with a curve the horse can walk */
  function fillet(pts) {
    if (pts.length < 3) return pts;
    var out = [pts[0]];
    for (var i = 1; i < pts.length - 1; i++) {
      var A = out[out.length - 1], B = pts[i], Cn = pts[i + 1];
      var l1 = Math.hypot(B[0] - A[0], B[1] - A[1]), l2 = Math.hypot(Cn[0] - B[0], Cn[1] - B[1]);
      if (l1 < 1e-3 || l2 < 1e-3) continue;
      var d1 = [(B[0] - A[0]) / l1, (B[1] - A[1]) / l1], d2 = [(Cn[0] - B[0]) / l2, (Cn[1] - B[1]) / l2];
      var cosT = Math.max(-1, Math.min(1, d1[0] * d2[0] + d1[1] * d2[1])), th = Math.acos(cosT);
      if (th < 0.08) { out.push(B); continue; }
      var tl = Math.min(0.48 * Math.min(l1, l2), 1.5 * Math.tan(Math.min(th, 2.6) / 2));
      var T1 = [B[0] - d1[0] * tl, B[1] - d1[1] * tl], T2 = [B[0] + d2[0] * tl, B[1] + d2[1] * tl], m = Math.max(3, Math.ceil(th * 5));
      for (var k = 0; k <= m; k++) { var u = k / m, a = (1 - u) * (1 - u), b = 2 * u * (1 - u), cc = u * u; out.push([a * T1[0] + b * B[0] + cc * T2[0], a * T1[1] + b * B[1] + cc * T2[1]]); }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }
  function pathOf(pts) {
    var cum = [0]; for (var i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { pts: pts, cum: cum, len: cum[cum.length - 1] };
  }
  function pathAt(pa, s) {
    s = Math.max(0, Math.min(pa.len, s));
    var lo = 1, hi = pa.cum.length - 1; while (lo < hi) { var mid = (lo + hi) >> 1; if (pa.cum[mid] < s) lo = mid + 1; else hi = mid; }
    var a = pa.pts[lo - 1], b = pa.pts[lo], L = pa.cum[lo] - pa.cum[lo - 1] || 1, u = (s - pa.cum[lo - 1]) / L;
    return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
  }
  function planRoute(c) {
    var start = roadNear(c.hx, c.hz, 1.5); if (start < 0) return false;
    var bfs = roadBfs(start), dest = pickErrand(c, bfs); if (!dest) return false;
    var cells = [], k = dest.cell; while (k !== -1) { cells.push(k); k = bfs.prev.get(k); } cells.reverse();
    var P0 = [c.hx, c.hz], h = [Math.cos(c.hyaw), -Math.sin(c.hyaw)], pts = [P0];
    var cs = cells.map(cellCenter);
    /* the cell it stands in counts only if it lies ahead and a little way off */
    var c0 = cs[0], toC0 = [c0[0] - P0[0], c0[1] - P0[1]], dC0 = Math.hypot(toC0[0], toC0[1]);
    var rest = (dC0 > 0.9 && (toC0[0] * h[0] + toC0[1] * h[1]) / dC0 > 0.3) ? cs : cs.slice(1);
    if (!rest.length) return false;
    var f1 = [rest[0][0] - P0[0], rest[0][1] - P0[1]], lf = Math.hypot(f1[0], f1[1]) || 1, dot = (f1[0] * h[0] + f1[1] * h[1]) / lf;
    if (dot < -0.25) {                                              /* the way lies behind: turn round */
      var loopR = 1.05, loop = teardrop(P0, h, loopR);
      function clear(lp) { return !lp.some(function (q) { return safe(function () { return S.sim.circleHit(q[0], q[1], 0.75); }, null); }); }
      if (!clear(loop)) { loopR = 0.8; loop = teardrop(P0, h, loopR); }
      pts = pts.concat(loop);
    }
    else pts.push([P0[0] + h[0] * 0.8, P0[1] + h[1] * 0.8]);        /* move off, then swing into the turn */
    pts = pts.concat(rest);
    c.path = pathOf(fillet(pts)); c.s = 0; c.dest = dest;
    return true;
  }
  /* a stop a cart may start from: its road runs on at least a few cells */
  function spawnStop(r) {
    var ok = LIFE.stops.filter(function (s) { var cc = cellCenter(s.cell); if (LIFE.carts.some(function (o) { return Math.hypot(o.hx - cc[0], o.hz - cc[1]) < 6; })) return false; var b = roadBfs(s.cell), m = 0; b.dist.forEach(function (d) { if (d > m) m = d; }); return m >= 2; });
    return ok.length ? ok[Math.floor(r() * ok.length)] : null;
  }
  function setLoad(c, load) {
    c.load = load || null;
    for (var kk in c.loads) c.loads[kk].visible = kk === c.load;
  }
  function makeCart(T, r) {
    var body = new G(), f0 = F(0, 0, 0, 0);
    K.cart(body, f0, null, r, true);
    body.beam(P(f0, 0.5, 0.42, 0.25), P(f0, 2.2, 0.8, 0.25), 0.05, C.timber);
    body.beam(P(f0, 0.5, 0.42, -0.25), P(f0, 2.2, 0.8, -0.25), 0.05, C.timber);
    var hcol = pick([lin(0x6B4A30), lin(0x8A6A4A), lin(0x4A3A2E), lin(0xA08060)], r), hb = new G(); K.horse(hb, F(0, 0, 0, 0), hcol, pick(C.cloth, r), true);
    var lgF = new G(), lgB = new G(), tg2 = new G(); K.horseLeg(lgF, hcol, true); K.horseLeg(lgB, hcol, false); K.horseTail(tg2, hcol);
    var wg = new G(); K.wheel(wg, F(0, 0, 0, 0), 0.3, 8);
    var grp = new T.Group(); grp.rotation.order = 'YZX';
    var mb = new T.Mesh(geoOf(body), S.br.sharedMat), wgeo = geoOf(wg);
    var w1 = new T.Mesh(wgeo, S.br.sharedMat), w2 = new T.Mesh(wgeo, S.br.sharedMat); w2.userData.shared = true;
    [mb, w1, w2].forEach(function (m) { m.castShadow = true; m.receiveShadow = true; grp.add(m); });
    w1.position.set(-0.1, 0.3, 0.37); w2.position.set(-0.1, 0.3, -0.37);
    /* the loads it can carry, shown as it fills and empties */
    var loads = {};
    ['hay', 'sacks', 'logs', 'ore', 'bread'].forEach(function (ld) {
      var lg = new G(); K.cartLoad(lg, f0, ld, r);
      var lm = new T.Mesh(geoOf(lg), S.br.sharedMat); lm.castShadow = true; lm.visible = false; grp.add(lm); loads[ld] = lm;
    });
    /* the horse is its own body: it leads, the cart follows on its shafts */
    var hg = new T.Group(); hg.rotation.order = 'YZX';
    var mh = new T.Mesh(geoOf(hb), LIFE.plain); mh.castShadow = true; hg.add(mh);
    var gF = geoOf(lgF), gB = geoOf(lgB), legs = [];
    [[0.34, 0.11, gF], [0.34, -0.11, gF], [-0.36, 0.11, gB], [-0.36, -0.11, gB]].forEach(function (q, k) {
      var lm = new T.Mesh(q[2], LIFE.plain); if (k === 1 || k === 3) lm.userData.shared = true;
      lm.position.set(q[0], 0.66, q[1]); lm.castShadow = true; mh.add(lm); legs.push(lm);
    });
    var tail = new T.Mesh(geoOf(tg2), LIFE.plain); tail.position.set(-0.56, 0.92, 0); tail.castShadow = true; mh.add(tail);
    LIFE.group.add(grp); LIFE.group.add(hg);
    return { grp: grp, hg: hg, horse: mh, legs: legs, tail: tail, wheels: [w1, w2], loads: loads, path: null, s: 0, v: 0, wait: 0, hroll: 0, aroll: 0, roll: 0, hx: 0, hz: 0, hyaw: 0, ax: 0, az: 0, load: null };
  }
  /* one step of the carter: think, drive, and let the cart be pulled */
  function cartStep(c, dt) {
    c.parked = false;
    if (c.wait > 0) {
      c.wait -= dt; c.v = 0;
      if (c.pendingLoad !== undefined && c.wait < c.loadAt) { setLoad(c, c.pendingLoad); c.pendingLoad = undefined; }
    } else if (!c.path) {
      if (LIFE.night) { c.parked = true; c.v = 0; }
      else if (planRoute(c)) c.fails = 0;
      else {
        c.fails = (c.fails || 0) + 1; c.wait = 3 + Math.random() * 3;
        var cp = safe(function () { return window.__engine.strategicCamera.camera.position; }, null);
        if (c.fails >= 2 && cp && Math.hypot(c.hx - cp.x, c.hz - cp.z) > 70) {
          var st = spawnStop(Math.random); if (st) {
            var cc = cellCenter(st.cell), nb = roadNeighbour(st.cell);
            c.hx = cc[0]; c.hz = cc[1]; c.hyaw = nb ? Math.atan2(-(nb[1] - cc[1]), nb[0] - cc[0]) : 0;
            c.ax = c.hx - Math.cos(c.hyaw) * 2.7; c.az = c.hz + Math.sin(c.hyaw) * 2.7; c.fails = 0; c.wait = 1;
          }
        }
      }
    } else {
      var pa = c.path, rem = pa.len - c.s;
      var p1 = pathAt(pa, c.s + 0.3), p0 = pathAt(pa, c.s - 0.3), p2 = pathAt(pa, c.s + 2.0), p3 = pathAt(pa, c.s + 2.6);
      var hA = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]), hB = Math.atan2(p3[1] - p2[1], p3[0] - p2[0]);
      var turn = Math.abs(Math.atan2(Math.sin(hB - hA), Math.cos(hB - hA)));
      var vt = 1.15 * (1 - Math.min(0.55, turn / Math.PI * 1.4));                 /* slow for the bends */
      vt = Math.min(vt, Math.sqrt(2 * 0.6 * Math.max(0, rem)) + 0.04);            /* and ease into the stop */
      /* traffic: carts in opposite lanes simply pass; a cart following another slows behind it;
       * in a true head-on (no room to pass) only one of the two gives way, so nobody deadlocks */
      var myIdx = LIFE.carts.indexOf(c), hdx = Math.cos(c.hyaw), hdz = -Math.sin(c.hyaw);
      for (var oi = 0; oi < LIFE.carts.length; oi++) {
        var o = LIFE.carts[oi]; if (o === c) continue;
        [[o.hx, o.hz, 4.2, 2.8], [o.ax, o.az, 3.0, 1.6]].forEach(function (q) {
          var ox = q[0] - c.hx, oz = q[1] - c.hz, od = Math.hypot(ox, oz); if (od > q[2] || od < 0.01) return;
          var ahead = (ox * hdx + oz * hdz) / od, lat = Math.abs(-hdz * ox + hdx * oz);
          if (ahead < 0.5 || lat > 1.0) return;                      /* not in my way */
          var sameWay = Math.cos(o.hyaw - c.hyaw) > 0.3;
          if (!sameWay && oi > myIdx) return;                        /* head-on: the later cart waits, this one goes */
          vt = Math.min(vt, Math.max(0, (od - q[3]) * 0.6));
        });
      }      /* villagers on the road: the carter stops for anyone walking in front of the horse */
      safe(function () {
        var cits = S.sim && S.sim.citizens; if (!cits) return;
        cits.forEach(function (q) {
          var ox = q.x - c.hx, oz = q.z - c.hz; if (Math.abs(ox) > 3.2 || Math.abs(oz) > 3.2) return;
          var od = Math.hypot(ox, oz) || 0.01, ah2 = (ox * hdx + oz * hdz) / od, lt2 = Math.abs(-hdz * ox + hdx * oz);
          if (ah2 > 0.4 && lt2 < 0.75) vt = Math.min(vt, Math.max(0, (od - 1.3) * 0.7));
        });
      });
      var dv = vt - c.v; c.v += Math.max(-1.0 * dt, Math.min(0.55 * dt, dv));      /* a horse takes a moment to get going */
      c.s = Math.min(pa.len, c.s + c.v * dt);
      var p = pathAt(pa, c.s), ah = pathAt(pa, c.s + 0.45), bh = pathAt(pa, c.s - 0.1);
      /* keep to the right-hand side of the road, easing out from a stop and back in at the next */
      var tg = [ah[0] - bh[0], ah[1] - bh[1]], tl = Math.hypot(tg[0], tg[1]) || 1;
      var lane = 0.42 * Math.min(1, c.s / 2.5, Math.max(0, rem - 0.3) / 2.5);
      c.hx = p[0] - tg[1] / tl * lane; c.hz = p[1] + tg[0] / tl * lane;
      var want = Math.atan2(-(ah[1] - bh[1]), ah[0] - bh[0]);
      if (Math.hypot(ah[0] - bh[0], ah[1] - bh[1]) > 0.05) {
        var dd = Math.atan2(Math.sin(want - c.hyaw), Math.cos(want - c.hyaw));
        c.hyaw += Math.max(-2.4 * dt, Math.min(2.4 * dt, dd * Math.min(1, dt * 9)));
      }
      c.hroll += c.v * dt;
      if (rem < 0.04 || c.s >= pa.len) {
        /* arrived: load at a farm or mill, unload at a store, rest a little at a visit */
        var d = c.dest; c.path = null; c.v = 0; c.lastKind = d && d.kind;
        c.wait = 4 + Math.random() * 4; c.loadAt = c.wait * 0.45;
        c.pendingLoad = d && d.kind === 'source' ? d.load : d && d.kind === 'store' ? null : c.load;
      }
    }
    /* the cart is pulled by its shafts from the horse's collar: its axle trails the hitch, so it
     * cuts corners and swings in behind like a real two-wheeled cart */
    var hx = Math.cos(c.hyaw), hz = -Math.sin(c.hyaw), colX = c.hx + hx * 0.42, colZ = c.hz + hz * 0.42;
    var ex = colX - c.ax, ez = colZ - c.az, el = Math.hypot(ex, ez) || 1;
    var nax = colX - ex / el * 2.3, naz = colZ - ez / el * 2.3;
    c.aroll += Math.hypot(nax - c.ax, naz - c.az) * (((nax - c.ax) * ex + (naz - c.az) * ez) >= 0 ? 1 : -1);
    /* ...but it never leaves the road: if the axle would cut a corner wider than the paving,
     * it is held to within 0.85 m of the route's centre line (so it can't clip houses or props) */
    if (c.path) {
      var best = null, bd = 1e9;
      for (var ss = Math.max(0, c.s - 5); ss <= c.s; ss += 0.25) { var pp = pathAt(c.path, ss), d2 = (pp[0] - nax) * (pp[0] - nax) + (pp[1] - naz) * (pp[1] - naz); if (d2 < bd) { bd = d2; best = pp; } }
      var dl = Math.sqrt(bd);
      if (best && dl > 0.85) { nax = best[0] + (nax - best[0]) / dl * 0.85; naz = best[1] + (naz - best[1]) / dl * 0.85; }
      /* keep the shaft length true after the nudge */
      var fx2 = colX - nax, fz2 = colZ - naz, fl2 = Math.hypot(fx2, fz2) || 1; nax = colX - fx2 / fl2 * 2.3; naz = colZ - fz2 / fl2 * 2.3;
    }
    c.ax = nax; c.az = naz; c.cyaw = Math.atan2(-(colZ - c.az), colX - c.ax);
    c.colX = colX; c.colZ = colZ;
  }
  /* DOVES ON THE ROOFS — small flocks sit along the ridges, turn and peck, and now and then
   * (or when the camera comes close) lift off together and flap over to another roof. */
  function ridgePerches(R) {
    var rg = R.ridge; if (!rg || rg.x1 - rg.x0 < 0.8) return null;
    return { R: R, y: R.oy + rg.y + 0.02, at: function (u) { var w = toWorld(R, rg.x0 + 0.3 + u * (rg.x1 - rg.x0 - 0.6), rg.z); return [w[0], w[1]]; }, yaw: R.f ? Math.atan2(R.f.c, -R.f.s) : 0 };
  }
  function birdSetup(list, seed) {
    LIFE.birds = []; LIFE.flocks = []; LIFE.roofs = [];
    var IM = lifeFindIM(), T = S.T; if (!IM || !T || !LIFE.group) return;
    list.forEach(function (R) { if (HOMEY[R.type] || /tavern|church|chapel|granary|warehouse|bakery/.test(R.type)) { var p = ridgePerches(R); if (p) LIFE.roofs.push(p); } });
    (W.perches || []).forEach(function (p) { LIFE.roofs.push(p); });             /* fences and rails too */
    var nF = Math.min(5, Math.floor(LIFE.roofs.length / 4)); if (!nF) return;
    var r = rngFrom(seed ^ 0xb1d5), col = lin(0x6A625C), wingCol = lin(0x4E4842);
    for (var f = 0; f < nF; f++) {
      var roof = LIFE.roofs[Math.floor(r() * LIFE.roofs.length)], n = 3 + Math.floor(r() * 3), fl = { roof: roof, mode: 0, t: 8 + r() * 25, members: [] };
      for (var k = 0; k < n; k++) {
        var u = Math.min(1, Math.max(0, 0.15 + k / n * 0.7 + (r() - 0.5) * 0.08)), p = roof.at(u);
        var b = { fl: fl, u: u, x: p[0], y: roof.y, z: p[1], yaw: roof.yaw + (r() < 0.5 ? 0 : Math.PI) + (r() - 0.5) * 0.6, peck: 0, ph: r() * 10, delay: k * 0.18 + r() * 0.2 };
        fl.members.push(b); LIFE.birds.push(b);
      }
      LIFE.flocks.push(fl);
    }
    var bg = new G(), f0 = F(0, 0, 0, 0);
    bg.blob(f0, 0, 0.07, 0, 0.065, 0.06, 0.12, col, 0);                 /* body, +z forward */
    bg.blob(f0, 0, 0.13, 0.09, 0.045, 0.042, 0.045, col, 0);            /* head */
    bg.box(f0, 0, 0.12, 0.14, 0.02, 0.015, 0.03, lin(0xC9A35A));        /* beak */
    bg.quad(P(f0, -0.03, 0.08, -0.08), P(f0, 0.03, 0.08, -0.08), P(f0, 0.045, 0.06, -0.2), P(f0, -0.045, 0.06, -0.2), wingCol);
    bg.quad(P(f0, -0.045, 0.06, -0.2), P(f0, 0.045, 0.06, -0.2), P(f0, 0.03, 0.08, -0.08), P(f0, -0.03, 0.08, -0.08), wingCol);
    var wg = new G();
    [-1, 1].forEach(function (s) {
      wg.card(P(f0, 0, 0.09, 0.05), P(f0, 0, 0.09, -0.06), P(f0, s * 0.2, 0.09 + 0.06, -0.04), P(f0, s * 0.2, 0.09 + 0.06, 0.02), wingCol);
    });
    var ib = new IM(geoOf(bg), LIFE.plain, LIFE.birds.length), iw = new IM(geoOf(wg), LIFE.plain, LIFE.birds.length);
    ib.name = 'tc_village_birds'; iw.name = 'tc_village_wings'; ib.frustumCulled = iw.frustumCulled = false; ib.castShadow = true;
    LIFE.group.add(ib); LIFE.group.add(iw); LIFE.imBird = ib; LIFE.imWing = iw;
    birdDraw(0, null);
  }
  function birdDraw(dt, cam) {
    if (!LIFE.imBird) return;
    var D = LIFE.dummy, i, any = false;
    LIFE.flocks.forEach(function (fl) {
      fl.t -= dt;
      var scare = cam && fl.mode === 0 && Math.hypot(fl.members[0].x - cam.x, fl.members[0].z - cam.z, (fl.members[0].y - cam.y)) < 9;
      if (fl.mode === 0 && ((fl.t < 0 && !LIFE.night) || scare) && LIFE.roofs.length > 1) {
        var to = fl.roof; for (var tries = 0; tries < 6 && (to === fl.roof || Math.hypot(to.R.x - fl.roof.R.x, to.R.z - fl.roof.R.z) > 70); tries++) to = LIFE.roofs[Math.floor(Math.random() * LIFE.roofs.length)];
        if (to !== fl.roof) {
          fl.mode = 1; fl.from = fl.roof; fl.roof = to; fl.k = 0;
          fl.members.forEach(function (b) { b.sx = b.x; b.sy = b.y; b.sz = b.z; var p = to.at(b.u); b.tx = p[0]; b.tz = p[1]; b.ty = to.y; b.fk = -b.delay; });
          fl.dur = Math.max(2.5, Math.hypot(to.R.x - fl.from.R.x, to.R.z - fl.from.R.z) / 7);
        } else fl.t = 10 + Math.random() * 20;
      }
      var flying = false;
      fl.members.forEach(function (b) {
        b.ph += dt;
        if (fl.mode === 1) {
          b.fk += dt / fl.dur;
          var k = Math.max(0, Math.min(1, b.fk)), e = k * k * (3 - 2 * k), hop = Math.sin(k * Math.PI) * (2.5 + fl.dur * 0.4);
          var nx = b.sx + (b.tx - b.sx) * e, nz = b.sz + (b.tz - b.sz) * e, ny = b.sy + (b.ty - b.sy) * e + hop;
          if (k > 0 && k < 1) { b.yaw = Math.atan2(nx - b.x, nz - b.z) || b.yaw; flying = true; }
          b.x = nx; b.y = ny; b.z = nz; b.air = k > 0 && k < 1;
          if (k < 1) flying = true;
        } else {
          b.air = false;
          if (Math.random() < dt * 0.25) b.yaw += (Math.random() - 0.5) * 2.2;
          if (Math.random() < dt * 0.3) b.peck = 0.6;
          b.peck = Math.max(0, b.peck - dt);
        }
      });
      if (fl.mode === 1 && !flying) { fl.mode = 0; fl.t = 20 + Math.random() * 35; }
    });
    for (i = 0; i < LIFE.birds.length; i++) {
      var b = LIFE.birds[i];
      if (cam && Math.hypot(b.x - cam.x, b.z - cam.z) > 150 && dt) continue;
      any = true;
      D.rotation.order = 'YXZ';
      D.position.set(b.x, b.y, b.z);
      D.rotation.set(b.air ? -0.15 : Math.sin(b.peck * 5.2) * 0.5, b.yaw, 0); D.scale.set(1.5, 1.5, 1.5);
      D.updateMatrix(); LIFE.imBird.setMatrixAt(i, D.matrix);
      var flap = b.air ? Math.sin(b.ph * 26) * 1.6 : -0.2;
      D.scale.set(b.air ? 1.5 : 0.5, flap * 1.5, 1.5);
      D.updateMatrix(); LIFE.imWing.setMatrixAt(i, D.matrix); D.scale.set(1, 1, 1);
      continue;
      D.updateMatrix(); LIFE.imWing.setMatrixAt(i, D.matrix);
    }
    if (any) { LIFE.imBird.instanceMatrix.needsUpdate = true; LIFE.imWing.instanceMatrix.needsUpdate = true; }
  }

  /* STALL KEEPERS — most stalls have someone behind the counter in daylight: a villager built
   * like the engine's own (same proportions and dress), who shifts their weight, looks about,
   * leans on the counter and now and then holds out the goods to passers-by. */
  function keeperSetup() {
    LIFE.keepers = [];
    if (!LIFE.group || !W.stallAt || !W.stallAt.length) return;
    var T = S.T, tunics = [lin(0x9C4A3A), lin(0x5E6E8C), lin(0x6E7D4E), lin(0x8A6A45), lin(0x7A5A7A)];
    var skins = [lin(0xE6BC98), lin(0xD9A982), lin(0xB98563), lin(0x8C5F43)], hairs = [lin(0x4A3324), lin(0x6B4B2E), lin(0x2E2620), lin(0xA0784A)];
    W.stallAt.forEach(function (st, k) {
      var r = rngFrom(hashStr('keeper:' + st[0].toFixed(1) + ':' + st[1].toFixed(1)));
      if (r() > 0.8 || st[3] === undefined) return;
      var tunic = pick(tunics, r), skin = pick(skins, r), hair = pick(hairs, r), f0 = F(0, 0, 0, 0);
      var bg = new G();
      [-1, 1].forEach(function (s) { bg.cyl(f0, 0.1 * s, 0.1, 0, 0.075, 0.085, 0.37, 5, lin(0x5C4A3A), lin(0x5C4A3A)); bg.box(f0, 0.1 * s, 0, 0.035, 0.14, 0.12, 0.2, lin(0x352622), lin(0x352622)); });
      bg.cyl(f0, 0, 0.36, 0, 0.215, 0.165, 0.19, 6, shade(tunic, 0.9), tunic);
      bg.cyl(f0, 0, 0.55, 0, 0.16, 0.245, 0.27, 6, tunic, tunic);
      bg.cyl(f0, 0, 0.81, 0, 0.245, 0.15, 0.06, 6, tunic, tunic);
      bg.cyl(f0, 0, 0.525, 0, 0.172, 0.172, 0.05, 6, lin(0x50392B), lin(0x50392B));
      bg.box(f0, 0, 0.36, 0.15, 0.23, 0.26, 0.025, lin(0xD7C3A0), lin(0xD7C3A0));          /* apron */
      bg.cyl(f0, 0, 0.84, 0, 0.075, 0.07, 0.09, 5, skin, skin);
      bg.blob(f0, 0, 1.0, 0.005, 0.135, 0.155, 0.13, skin, 0);
      bg.box(f0, 0, 0.99, 0.127, 0.035, 0.045, 0.03, shade(skin, 0.9), shade(skin, 0.9));
      if (r() < 0.5) bg.cyl(f0, 0, 1.075, -0.01, 0.14, 0.12, 0.08, 6, hair, hair);
      else { bg.cyl(f0, 0, 1.07, -0.01, 0.15, 0.16, 0.09, 6, lin(0xD7C3A0), lin(0xD7C3A0)); }
      var ag = new G();
      ag.cyl(f0, 0, -0.27, 0, 0.05, 0.066, 0.27, 6, tunic, tunic);
      ag.box(f0, 0, -0.38, 0.005, 0.085, 0.085, 0.08, skin, skin);
      var grp = new T.Group(); grp.rotation.order = 'YXZ';
      var body = new T.Mesh(geoOf(bg), LIFE.plain); body.castShadow = true; grp.add(body);
      var ageo = geoOf(ag), arms = [-1, 1].map(function (s, i) { var m = new T.Mesh(ageo, LIFE.plain); if (i) m.userData.shared = true; m.position.set(0.217 * s, 0.82, 0); m.castShadow = true; body.add(m); return m; });
      /* behind the counter, facing the street: stall frame local (0.3, -0.72) */
      var c = Math.cos(st[2]), s2 = Math.sin(st[2]), lx = 0.3, lz = -0.72;
      grp.position.set(st[0] + lx * c + lz * s2, st[3], st[1] - lx * s2 + lz * c);
      grp.rotation.y = st[2];
      LIFE.group.add(grp);
      LIFE.keepers.push({ grp: grp, body: body, arms: arms, yaw: st[2], ph: r() * 10, offerAt: 3 + r() * 8, offer: 0 });
    });
  }
  function keeperFrame(dt, now, cam) {
    (LIFE.keepers || []).forEach(function (k, i) {
      k.grp.visible = !LIFE.night && Math.hypot(k.grp.position.x - cam.x, k.grp.position.z - cam.z) < 120;
      if (!k.grp.visible) return;
      k.ph += dt;
      /* look about the street, sway a little, lean on the counter */
      k.grp.rotation.y = k.yaw + Math.sin(k.ph * 0.35 + i) * 0.35 + Math.sin(k.ph * 0.13) * 0.2;
      k.body.rotation.z = Math.sin(k.ph * 0.9) * 0.03;
      k.body.position.y = Math.abs(Math.sin(k.ph * 0.9)) * 0.008;
      /* now and then hold out the goods */
      k.offerAt -= dt;
      if (k.offerAt < 0 && !k.offer) { k.offer = 2.2; k.offerAt = 6 + Math.random() * 9; }
      if (k.offer > 0) k.offer = Math.max(0, k.offer - dt);
      var lift = k.offer > 0 ? Math.sin(Math.min(1, (2.2 - k.offer) / 0.5) * Math.PI / 2) * Math.min(1, k.offer / 0.5) : 0;
      k.arms[1].rotation.x = -0.55 - 0.85 * lift;                 /* right hand: on the counter, then held out */
      k.arms[0].rotation.x = -0.45 + Math.sin(k.ph * 0.7) * 0.05;  /* left hand rests on the counter */
    });
  }

  /* ---- THE VILLAGE'S SMALL LIVES: dogs, cats, butterflies and bees ------------------------- */
  K.dogBody = function (g, col, dark) {
    var f = F(0, 0, 0, 0);
    g.blob(f, 0, 0.36, 0, 0.27, 0.12, 0.11, col, 0);
    g.blob(f, 0.17, 0.39, 0, 0.13, 0.13, 0.11, col, 0);
    g.beam(P(f, 0.22, 0.42, 0), P(f, 0.31, 0.52, 0), 0.09, col);
    g.blob(f, 0.36, 0.55, 0, 0.1, 0.085, 0.08, col, 0);
    g.box(f, 0.47, 0.5, 0, 0.1, 0.06, 0.065, dark, dark);
    g.box(f, 0.52, 0.53, 0, 0.025, 0.025, 0.03, lin(0x1E1A18), lin(0x1E1A18));
    g.box(f, 0.33, 0.62, 0.05, 0.04, 0.07, 0.03, dark, dark); g.box(f, 0.33, 0.62, -0.05, 0.04, 0.07, 0.03, dark, dark);
  };
  K.dogLeg = function (g, col) { var f = F(0, 0, 0, 0); g.beam(P(f, 0, 0, 0), P(f, 0, -0.28, 0), 0.05, col); g.box(f, 0.01, -0.3, 0, 0.06, 0.03, 0.05, shade(col, 0.7), shade(col, 0.7)); };
  K.tailBeam = function (g, col, len, w) { var f = F(0, 0, 0, 0); g.beam(P(f, 0, 0, 0), P(f, -len * 0.7, len * 0.7, 0), w, col); };
  K.catBody = function (g, col, eye) {
    var f = F(0, 0, 0, 0);
    g.blob(f, -0.03, 0.13, 0, 0.12, 0.1, 0.08, col, 0);            /* sitting haunch */
    g.blob(f, 0.03, 0.22, 0, 0.065, 0.11, 0.06, col, 0);           /* chest, upright */
    g.blob(f, 0.07, 0.33, 0, 0.06, 0.055, 0.055, col, 0);          /* head */
    g.cyl(f, 0.07, 0.36, 0.03, 0.018, 0, 0.05, 3, col, col); g.cyl(f, 0.07, 0.36, -0.03, 0.018, 0, 0.05, 3, col, col);
    g.box(f, 0.125, 0.335, 0.02, 0.01, 0.015, 0.012, eye, eye); g.box(f, 0.125, 0.335, -0.02, 0.01, 0.015, 0.012, eye, eye);
    g.box(f, 0.08, 0.06, 0.03, 0.04, 0.12, 0.03, col, col); g.box(f, 0.08, 0.06, -0.03, 0.04, 0.12, 0.03, col, col);
  };
  function walkable(x, z, rad) {
    if (cellIdx(x, z) < 0) return false;
    if (W.grid.island && W.grid.island[cellIdx(x, z)] < 0) return false;
    if (hAt(x, z) < W.seaY + 0.3) return false;
    return !safe(function () { return S.sim.circleHit(x, z, rad); }, null);
  }
  function standY(x, z) { return safe(function () { return S.br && window.__engine.gameplay.citizenRender.heightAt(x, z); }, null) || hAt(x, z); }
  function petsSetup(list, seed) {
    LIFE.dogs = []; LIFE.cats = []; LIFE.flies = []; LIFE.bees = [];
    var T = S.T, IM = lifeFindIM(); if (!T || !LIFE.group) return;
    var r = rngFrom(seed ^ 0xd06), homes = list.filter(function (R) { return HOMEY[R.type]; });
    /* the places a dog likes: house fronts and road cells near homes */
    var haunts = [];
    homes.forEach(function (R) { if (R.hasDoor) { var w = toWorld(R, R.doorX + 0.9, R.z1 + 1.7); haunts.push(w); } });
    var road = W.grid.road, n = W.res;
    for (var k = 0; k < road.length; k++) if (road[k]) { var cc = cellCenter(k); if (homes.some(function (R) { return Math.hypot(R.x - cc[0], R.z - cc[1]) < 14; })) haunts.push(cc); }
    haunts = haunts.filter(function (h) { return walkable(h[0], h[1], 0.3); });
    LIFE.haunts = haunts;
    var nd = Math.min(4, Math.floor(homes.length / 4));
    for (var d = 0; d < nd && haunts.length > 2; d++) {
      var col = pick([lin(0x7A5A3A), lin(0x3A302A), lin(0xC9B08A), lin(0x9A6A40), lin(0xE8E0D0)], r), dark = shade(col, 0.6);
      var bg = new G(); K.dogBody(bg, col, dark);
      var lg = new G(); K.dogLeg(lg, col); var tgd = new G(); K.tailBeam(tgd, col, 0.2, 0.04);
      var grp = new T.Group(); grp.rotation.order = 'YZX';
      var body = new T.Mesh(geoOf(bg), LIFE.plain); body.castShadow = true; grp.add(body);
      var lgeo = geoOf(lg), legs = [[0.2, 0.07], [0.2, -0.07], [-0.18, 0.07], [-0.18, -0.07]].map(function (q, i) { var m = new T.Mesh(lgeo, LIFE.plain); if (i) m.userData.shared = true; m.position.set(q[0], 0.3, q[1]); body.add(m); return m; });
      var tail = new T.Mesh(geoOf(tgd), LIFE.plain); tail.position.set(-0.26, 0.4, 0); body.add(tail);
      var h0 = haunts[Math.floor(r() * haunts.length)];
      LIFE.group.add(grp);
      var dog = { grp: grp, body: body, legs: legs, tail: tail, x: h0[0], z: h0[1], yaw: r() * 6.28, state: 'rest', t: 2 + r() * 6, tx: h0[0], tz: h0[1], roll: 0, pose: 0, poseT: 0 };
      var sd = LIFE.savedDogs && LIFE.savedDogs[d];
      if (sd && walkable(sd.x, sd.z, 0.15)) { dog.x = sd.x; dog.z = sd.z; dog.yaw = sd.yaw; dog.state = sd.state; dog.t = sd.t; dog.tx = sd.tx; dog.tz = sd.tz; dog.pose = sd.pose || 0; dog.poseT = dog.pose; }
      LIFE.dogs.push(dog);
    }
    /* cats on doorsteps */
    var nc = Math.min(5, Math.floor(homes.length / 3));
    var doors = homes.filter(function (R) { return R.hasDoor; }).sort(function (a, b) { return ((b.b && b.b.tier) || 0) - ((a.b && a.b.tier) || 0); }).map(function (R) { var w = toWorld(R, R.doorX - 0.75, R.z1 + 0.45); return [w[0], w[1], R.yaw]; }).filter(function (h) { return walkable(h[0], h[1], 0.12); });
    LIFE.doors = doors;
    for (var c = 0; c < nc && doors.length; c++) {
      var ccol = pick([lin(0x3A3430), lin(0xC07A3A), lin(0x8A8580), lin(0xE6DED2), lin(0x5A4A3A)], r);
      var cg = new G(); K.catBody(cg, ccol, lin(0x9AB04A)); var ctg = new G(); K.tailBeam(ctg, ccol, 0.22, 0.03);
      var cgrp = new T.Group(); var cb = new T.Mesh(geoOf(cg), LIFE.plain); cb.castShadow = true; cgrp.add(cb);
      var ctail = new T.Mesh(geoOf(ctg), LIFE.plain); ctail.position.set(-0.12, 0.08, 0); ctail.rotation.y = 0.6; cb.add(ctail);
      var spot = doors[(c * 3 + Math.floor(r() * doors.length)) % doors.length];
      LIFE.group.add(cgrp);
      var cat = { grp: cgrp, body: cb, tail: ctail, x: spot[0], z: spot[1], yaw: spot[2] + (r() - 0.5), state: 'sit', t: 15 + r() * 30, ph: r() * 10 };
      var sc = LIFE.savedCats && LIFE.savedCats[c];
      if (sc && walkable(sc.x, sc.z, 0.08)) { cat.x = sc.x; cat.z = sc.z; cat.yaw = sc.yaw; cat.state = sc.state; cat.t = sc.t; cat.tx = sc.tx; cat.tz = sc.tz; cat.tyaw = sc.tyaw; }
      LIFE.cats.push(cat);
    }
    /* butterflies over the flowers, bees about the hives (one instanced mesh each) */
    if (IM) {
      var fs = (W.flowerSpots || []).slice(0, 18);
      var f0 = F(0, 0, 0, 0), wl = new G(), wr = new G(), wc = lin(0xF2E6B0);
      wl.card(P(f0, -0.01, 0, 0.004), P(f0, 0.05, 0, 0.004), P(f0, 0.06, 0, 0.065), P(f0, -0.02, 0, 0.05), wc);
      wr.card(P(f0, -0.01, 0, -0.004), P(f0, -0.02, 0, -0.05), P(f0, 0.06, 0, -0.065), P(f0, 0.05, 0, -0.004), wc);
      var Col = safe(function () { return window.__engine.sky.sun.color.constructor; }, null);
      var cols = [[1, 1, 1], [1.0, 0.62, 0.3], [1.05, 1.08, 1.25], [0.75, 0.85, 1.3], [1.0, 0.95, 0.55]];
      var nfly = Math.min(30, fs.length * 2);
      if (nfly) {
        var gl = geoOf(wl), gr = geoOf(wr);
        var iml = new IM(gl, LIFE.plain, nfly), imr = new IM(gr, LIFE.plain, nfly);
        [iml, imr].forEach(function (m) { m.name = 'tc_village_butterflies'; m.frustumCulled = false; LIFE.group.add(m); });
        for (var b = 0; b < nfly; b++) {
          var cl = pick(cols, r);
          if (Col && iml.setColorAt) { var cc2 = new Col(cl[0], cl[1], cl[2]); iml.setColorAt(b, cc2); imr.setColorAt(b, cc2); }
        }
        LIFE.flyIM = iml; LIFE.flyIM2 = imr;
        for (var q = 0; q < nfly; q++) { var s0 = fs[q % fs.length]; LIFE.flies.push({ cx: s0[0], cy: s0[1], cz: s0[2], ph: r() * 20, sp: 0.6 + r() * 0.6, rad: 0.5 + r() * 0.9 }); }
      }      var hs = (W.hiveSpots || []).slice(0, 8), nbee = hs.length * 5;
      if (nbee) {
        var bgm = new G(); bgm.box(F(0, 0, 0, 0), 0, 0, 0, 0.035, 0.03, 0.05, lin(0x3A2E1A), lin(0xD8A83A));
        var bim = new IM(geoOf(bgm), LIFE.plain, nbee); bim.name = 'tc_village_bees'; bim.frustumCulled = false;
        LIFE.group.add(bim); LIFE.beeIM = bim;
        for (var q2 = 0; q2 < nbee; q2++) { var h2 = hs[Math.floor(q2 / 5)]; LIFE.bees.push({ cx: h2[0], cy: h2[1], cz: h2[2], ph: r() * 20, sp: 2 + r() * 2, rad: 0.3 + r() * 0.8 }); }
      }
    }
    safe(function () { sheepSetup(homes, rngFrom(seed ^ 0x5eef)); });
  }
  /* ---------------------------------------------------------------------
   * THE FLOCKS: a village keeps sheep. Once there are enough homes, a flock or two grazes the
   * open meadow at the edge of the village - heads down and cropping, drifting a few steps,
   * wandering on together, lying down to chew; at night the flock beds down.
   * ------------------------------------------------------------------- */
  function sheepSetup(homes, r) {
    LIFE.sheep = []; LIFE.pastures = [];
    var T = S.T; if (!T || !LIFE.group || homes.length < 5) return;
    var nFlocks = homes.length >= 14 ? 2 : 1, tries = 0;
    while (LIFE.pastures.length < nFlocks && tries++ < 90) {
      var R = homes[Math.floor(r() * homes.length)], a = r() * 6.283, d = 13 + r() * 12;
      var cx = R.x + Math.cos(a) * d, cz = R.z + Math.sin(a) * d;
      if (!placeOK(cx, cz, 3.2, null, { free: true, slope: 1.1 })) continue;
      var ok = true;
      for (var q = 0; q < 6 && ok; q++) { var qa = q / 6 * 6.283; if (!placeOK(cx + Math.cos(qa) * 3.6, cz + Math.sin(qa) * 3.6, 0.4, null, { free: true, slope: 0.8 })) ok = false; }
      if (!ok || LIFE.pastures.some(function (p) { return Math.hypot(p[0] - cx, p[1] - cz) < 18; })) continue;
      LIFE.pastures.push([cx, cz, 4.2]);
    }
    if (!LIFE.pastures.length) return;
    var face = lin(0x3A322C), F0 = F(0, 0, 0, 0);
    var legG = new G(); legG.box(F0, 0, -0.3, 0, 0.055, 0.32, 0.055, face, face);
    var legGeo = geoOf(legG), k = 0;
    LIFE.pastures.forEach(function (pa, fi) {
      var n = 4 + Math.floor(r() * 3);
      for (var i = 0; i < n; i++, k++) {
        var black = r() < 0.12, wool = black ? lin(0x3E3732) : pick([lin(0xE6E0D2), lin(0xDCD4C2), lin(0xEAE5DA)], r);
        var bg = new G();
        bg.blob(F0, 0, 0.42, 0, 0.3, 0.2, 0.21, wool, 0.2);
        bg.blob(F0, -0.1, 0.53, 0, 0.2, 0.12, 0.17, shade(wool, 1.04), 0.32);
        bg.blob(F0, 0.12, 0.5, 0, 0.18, 0.12, 0.16, shade(wool, 0.98), 0.32);
        bg.blob(F0, -0.3, 0.46, 0, 0.06, 0.07, 0.05, wool, 0);
        var hg2 = new G();
        hg2.blob(F0, 0.13, -0.04, 0, 0.11, 0.07, 0.062, face, 0.05);
        hg2.blob(F0, 0.04, 0.03, 0, 0.075, 0.06, 0.075, wool, 0.25);
        [-1, 1].forEach(function (sd) { hg2.beam(P(F0, 0.07, 0.01, sd * 0.05), P(F0, 0.04, 0.0, sd * 0.13), 0.04, face); });
        var grp = new T.Group(); grp.rotation.order = 'YZX';
        var body = new T.Mesh(geoOf(bg), LIFE.plain); body.castShadow = true; grp.add(body);
        var head = new T.Mesh(geoOf(hg2), LIFE.plain); head.position.set(0.28, 0.52, 0); body.add(head);
        var legs = [[0.17, 0.09], [0.17, -0.09], [-0.17, 0.09], [-0.17, -0.09]].map(function (q) { var m = new T.Mesh(legGeo, LIFE.plain); m.userData.shared = true; m.position.set(q[0], 0.33, q[1]); body.add(m); return m; });
        if (k === 0) legs[0].userData.shared = false;          /* one owner disposes the shared leg */
        LIFE.group.add(grp);
        var sa = r() * 6.283, sr = Math.sqrt(r()) * pa[2] * 0.7;
        var sh = { grp: grp, body: body, head: head, legs: legs, flock: fi, x: pa[0] + Math.cos(sa) * sr, z: pa[1] + Math.sin(sa) * sr, yaw: r() * 6.283, state: 'graze', t: 3 + r() * 8, tx: 0, tz: 0, roll: 0, lieT: 0, ph: r() * 10 };
        var sv = LIFE.savedSheep && LIFE.savedSheep[k];
        if (sv && Math.hypot(sv.x - pa[0], sv.z - pa[1]) < pa[2] + 1) { sh.x = sv.x; sh.z = sv.z; sh.yaw = sv.yaw; sh.state = sv.state === 'walk' ? 'graze' : sv.state; sh.t = sv.t; }
        LIFE.sheep.push(sh);
      }
    });
  }
  function sheepFrame(dt, now, cam) {
    var night = LIFE.night;
    (LIFE.sheep || []).forEach(function (s, i) {
      var pa = LIFE.pastures[s.flock]; if (!pa) return;
      s.t -= dt; s.ph += dt;
      if (night && s.state !== 'lie') { s.state = 'lie'; s.t = 30; }
      if (s.t < 0) {
        var roll = Math.random();
        if (night) s.t = 20;
        else if (s.state === 'lie') { s.state = 'graze'; s.t = 4 + Math.random() * 6; }
        else if (roll < 0.55) {
          /* wander on, keeping with the flock: a spot near the flock's middle */
          var mx = 0, mz = 0, nn = 0;
          LIFE.sheep.forEach(function (o) { if (o.flock === s.flock) { mx += o.x; mz += o.z; nn++; } });
          mx = mx / nn * 0.6 + pa[0] * 0.4; mz = mz / nn * 0.6 + pa[1] * 0.4;
          var a = Math.random() * 6.283, d = 0.6 + Math.random() * 2.2, tx = mx + Math.cos(a) * d, tz = mz + Math.sin(a) * d;
          if (Math.hypot(tx - pa[0], tz - pa[1]) < pa[2] && placeOK(tx, tz, 0.3, null, { free: true, slope: 0.9 })) { s.tx = tx; s.tz = tz; s.state = 'walk'; s.t = 12; }
          else s.t = 2;
        } else if (roll < 0.85) { s.state = 'graze'; s.t = 5 + Math.random() * 9; }
        else { s.state = 'lie'; s.t = 14 + Math.random() * 20; }
      }
      var speed = 0;
      if (s.state === 'walk' || (s.state === 'graze' && Math.sin(s.ph * 0.7 + i) > 0.85)) {
        var gx = s.state === 'walk' ? s.tx : s.x + Math.cos(s.yaw) * 0.5, gz = s.state === 'walk' ? s.tz : s.z - Math.sin(s.yaw) * 0.5;
        var dx = gx - s.x, dz = gz - s.z, L = Math.hypot(dx, dz);
        if (s.state === 'walk' && L < 0.12) { s.state = 'graze'; s.t = 4 + Math.random() * 8; }
        else {
          speed = s.state === 'walk' ? 0.42 : 0.12;
          var want = Math.atan2(-dz, dx); s.yaw += Math.max(-2.5 * dt, Math.min(2.5 * dt, Math.atan2(Math.sin(want - s.yaw), Math.cos(want - s.yaw))));
          var step = Math.min(L, speed * dt), nx = s.x + Math.cos(s.yaw) * step, nz = s.z - Math.sin(s.yaw) * step;
          /* a step aside from a flock-mate standing too close */
          LIFE.sheep.forEach(function (o) { if (o !== s) { var ex = nx - o.x, ez = nz - o.z, e = Math.hypot(ex, ez); if (e < 0.55 && e > 1e-3) { nx += ex / e * (0.55 - e) * 0.5; nz += ez / e * (0.55 - e) * 0.5; } } });
          if (Math.hypot(nx - pa[0], nz - pa[1]) < pa[2] + 0.6) { s.roll += Math.hypot(nx - s.x, nz - s.z); s.x = nx; s.z = nz; }
          else if (s.state === 'walk') { s.state = 'graze'; s.t = 3; }
        }
      }
      var far = Math.hypot(s.x - cam.x, s.z - cam.z) > 110;
      s.grp.visible = !far; if (far) return;
      s.lieT += ((s.state === 'lie' ? 1 : 0) - s.lieT) * Math.min(1, dt * 2.5);
      var lie = s.lieT, moving = speed > 0;
      s.grp.position.set(s.x, standY(s.x, s.z) - 0.01 - lie * 0.24, s.z);
      s.grp.rotation.set(0, s.yaw, 0);
      var ph = s.roll / 0.4 * Math.PI * 2, offs = [0, Math.PI, Math.PI, 0];
      s.legs.forEach(function (l, k) { l.rotation.z = (moving ? Math.sin(ph + offs[k]) * 0.4 : 0) + lie * (k < 2 ? 1.4 : -1.4); });
      /* the head: down and cropping while grazing, up and chewing while lying or walking */
      var graze = s.state === 'graze' && !moving ? 1 : 0;
      s.head.rotation.z = graze ? -0.95 + 0.08 * Math.sin(s.ph * 5 + i) : 0.05 * Math.sin(s.ph * 0.8 + i) + (lie ? 0.1 : 0);
      s.head.rotation.y = graze ? 0.15 * Math.sin(s.ph * 0.6 + i) : 0.35 * Math.sin(s.ph * 0.3 + i * 2);
      s.body.position.y = moving ? Math.abs(Math.sin(ph)) * 0.02 : 0.004 * Math.sin(s.ph * 1.6 + i);
    });
  }
  /* ---------------------------------------------------------------------
   * THE GROUND: the village's earth is no flat green carpet. Grass grows in clumps of blades,
   * in patches - thick along walls, fences and in quiet corners, thin beside the roads and
   * never on them; tall grass and low clover where it is left alone; wildflowers in patches of
   * one colour; and the earth is trodden bare in front of every door, around wells, benches and
   * stalls. The blades are in the sway layer: the meadow moves with the trees.
   * ------------------------------------------------------------------- */
  /* the terrain's own grass greens, a touch brighter (the props' light is a little dimmer than the ground's) */
  var GRASS = [[0.27, 0.54, 0.11], [0.22, 0.47, 0.095], [0.33, 0.57, 0.13], [0.25, 0.5, 0.14], [0.36, 0.55, 0.15]];
  function vnoise(x, z, salt) {
    var xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
    function h(a, b) { return (hashStr(a + ',' + b + ',' + salt) % 1000) / 1000; }
    var u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
    return (h(xi, zi) * (1 - u) + h(xi + 1, zi) * u) * (1 - v) + (h(xi, zi + 1) * (1 - u) + h(xi + 1, zi + 1) * u) * v;
  }
  /* a clump of grass blades, each a thin two-sided blade leaning out from the root */
  function grassTuft(g, x, z, y, n, hMin, hMax, col, r) {
    g.swayBase = y;
    var L = g.leaf || (g.leaf = new G()), nc = L.noCraft; L.noCraft = true;      /* no contact shade: blades are lit like the lawn they grow from */
    for (var i = 0; i < n; i++) {
      var a = r() * 6.283, lean = 0.05 + r() * 0.12, hh = hMin + r() * (hMax - hMin), w = 0.032 + r() * 0.022;
      var bx = x + Math.cos(a) * 0.04 * r(), bz = z + Math.sin(a) * 0.04 * r(), px = -Math.sin(a) * w, pz = Math.cos(a) * w;
      var tip = [bx + Math.cos(a) * lean, y + hh, bz + Math.sin(a) * lean], c = shade(col, 0.9 + r() * 0.28);
      g.tri([bx - px, y - 0.02, bz - pz], [bx + px, y - 0.02, bz + pz], tip, c);
      g.tri([bx + px, y - 0.02, bz + pz], [bx - px, y - 0.02, bz - pz], tip, shade(c, 0.94));
    }
    L.noCraft = nc; g.swayBase = undefined;
  }
  /* a five-petalled flower head on a stem */
  function wildFlower(g, x, z, y, hh, col, r) {
    g.swayBase = y;
    var top = [x + (r() - 0.5) * 0.03, y + hh, z + (r() - 0.5) * 0.03], s = 0.012;
    g.tri([x - s, y - 0.01, z], [x + s, y - 0.01, z], top, lin(0x557A34)); g.tri([x + s, y - 0.01, z], [x - s, y - 0.01, z], top, lin(0x4A6E2E));
    var rr = 0.035 + r() * 0.02, a0 = r() * 6.283, c = [top[0], top[1] + 0.012, top[2]];
    for (var k = 0; k < 5; k++) {
      var a = a0 + k / 5 * 6.283, b = a + 0.9;
      var p1 = [top[0] + Math.cos(a) * rr, top[1], top[2] + Math.sin(a) * rr], p2 = [top[0] + Math.cos(b) * rr * 0.55, top[1] + 0.006, top[2] + Math.sin(b) * rr * 0.55];
      g.tri(c, p2, p1, shade(col, 0.95 + 0.1 * (k % 2))); g.tri(c, p1, p2, shade(col, 0.8));
    }
    g.tri([c[0] - 0.01, c[1] + 0.004, c[2]], [c[0] + 0.01, c[1] + 0.004, c[2]], [c[0], c[1] + 0.004, c[2] + 0.012], lin(0xD9A93A));
    g.swayBase = undefined;
  }
  /* trodden earth: a ragged patch draped on the ground, bare in the middle, grassy at the rim */
  function wornEarth(g, cx, cz, rad, r) {
    var n = 12, rings = [0, 0.4, 0.75, 1], jit = [], i, k, pts = [];
    for (i = 0; i < n; i++) jit.push(0.72 + r() * 0.32);
    for (k = 0; k < rings.length; k++) {
      var row = [];
      for (i = 0; i < n; i++) {
        var a = i / n * 6.283, rr = rad * rings[k] * (k ? jit[i] : 0), x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
        row.push([x, hAt(x, z) + 0.035, z]);
      }
      pts.push(row);
    }
    var soil = lin(0x7C6246), dust = lin(0x8C7656), rim = mix3(lin(0x8C7656), GRASS[0], 0.45);
    var oldTag = g.tag; g.tag = 3;
    for (k = 0; k < rings.length - 1; k++) for (i = 0; i < n; i++) {
      var i2 = (i + 1) % n, col = k === 0 ? soil : k === 1 ? dust : rim;
      if (k === 0) g.tri(pts[0][0], pts[1][i2], pts[1][i], col);
      else { g.tri(pts[k][i], pts[k][i2], pts[k + 1][i2], col); g.tri(pts[k][i], pts[k + 1][i2], pts[k + 1][i], col); }
    }
    g.tag = oldTag;
  }
  function ground(gOf, list, seed, st) {
    if (!list.length) return;
    var r = rngFrom(seed ^ 0x67a55), x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
    list.forEach(function (R) { x0 = Math.min(x0, R.x); x1 = Math.max(x1, R.x); z0 = Math.min(z0, R.z); z1 = Math.max(z1, R.z); });
    x0 -= 16; x1 += 16; z0 -= 16; z1 += 16;
    var road = W.grid.road, nT = 0, nTall = 0, nClover = 0, nFl = 0, nWorn = 0;
    function nearRoad(x, z) {
      for (var dz = -1; dz <= 1; dz++) for (var dx = -1; dx <= 1; dx++) { var k = cellIdx(x + dx * 1.3, z + dz * 1.3); if (k >= 0 && road && road[k]) return true; }
      return false;
    }
    function nearBuilt(x, z) { var k = cellIdx(x, z); return k >= 0 && W.owner.get(k) !== undefined; }
    /* trodden earth first, so the grass keeps off it */
    var worn = [];
    list.forEach(function (R) {
      if (!HOMEY[R.type] && !CIVIC[R.type] && R.type !== 'tavern' && R.type !== 'bakery' && R.type !== 'blacksmith') return;
      if (!R.hasDoor) return;
      var w = toWorld(R, R.doorX, R.z1 + 1.05), rr = 0.85 + r() * 0.35;
      if (cellIdx(w[0], w[1]) >= 0 && !(road && road[cellIdx(w[0], w[1])])) { wornEarth(gOf(w[0], w[1]), w[0], w[1], rr, r); worn.push([w[0], w[1], rr]); nWorn++; }
    });
    (W.wornSpots || []).forEach(function (s) { wornEarth(gOf(s[0], s[1]), s[0], s[1], s[2], r); worn.push(s); nWorn++; });
    function onWorn(x, z) { for (var i = 0; i < worn.length; i++) if (Math.hypot(worn[i][0] - x, worn[i][1] - z) < worn[i][2] * 0.85) return true; return false; }
    /* the grass */
    /* only where the village is: the ground cells within a dozen metres of a building */
    var cells = new Set(), cr = 3;
    list.forEach(function (R) {
      var cx0 = Math.floor((R.x + W.half) / W.cell), cz0 = Math.floor((R.z + W.half) / W.cell);
      for (var dz = -cr; dz <= cr; dz++) for (var dx = -cr; dx <= cr; dx++) {
        var cx = cx0 + dx, cz = cz0 + dz; if (cx < 0 || cz < 0 || cx >= W.res || cz >= W.res) continue;
        cells.add(cz * W.res + cx);
      }
    });
    var samples = [];
    cells.forEach(function (k) { var c = cellCenter(k); for (var s = 0; s < 20; s++) samples.push([c[0] + (r() - 0.5) * W.cell, c[1] + (r() - 0.5) * W.cell]); });
    for (var si = 0; si < samples.length; si++) {
      if (nT > 6500) break;
      var x = samples[si][0], z = samples[si][1];
      var n1 = vnoise(x * 0.13, z * 0.13, 7), dens = 0.15 + Math.max(0, (n1 - 0.3) / 0.4);
      var built = nearBuilt(x, z);
      if (built) dens += 0.35;
      if (nearRoad(x, z)) dens *= 0.2;
      if (r() > Math.min(0.9, dens)) continue;
      var k = cellIdx(x, z); if (k < 0 || (road && road[k])) continue;
      if (onWorn(x, z) || !placeOK(x, z, 0.1, null, { anyOwner: true, slope: 2 })) continue;
      var y = hAt(x, z), n2 = vnoise(x * 0.21 + 40, z * 0.21, 11), col = GRASS[Math.floor(vnoise(x * 0.3, z * 0.3, 3) * GRASS.length) % GRASS.length], g = gOf(x, z);
      if (n2 > 0.66 && !built && nTall < 900) { grassTuft(g, x, z, y, 10 + Math.floor(r() * 5), 0.3, 0.52, shade(col, 0.92), r); nTall++; }
      else if (n2 < 0.18 && nClover < 300) { g.blob(F(x, y - 0.03, z, r() * 6.28), 0, 0, 0, 0.16 + r() * 0.08, 0.05, 0.13 + r() * 0.06, shade(GRASS[1], 0.9 + r() * 0.15), 0.35); nClover++; }
      else grassTuft(g, x, z, y, 7 + Math.floor(r() * 4), 0.13, 0.3, col, r);
      nT++;
    }
    /* wildflowers in patches of one colour, along the roads, by the houses and in the open */
    var FL = [lin(0xF2EEE2), lin(0xE8D35A), lin(0x9C7FD9), lin(0xDF8EC9), lin(0x7F9FD6), lin(0xF2EEE2), lin(0xE8D35A)];
    var fcells = Array.from(cells);
    for (var fi = 0; fi < fcells.length; fi++) {
      if (nFl > 160) break;
      var fcc = cellCenter(fcells[fi]), cx = fcc[0] + (r() - 0.5) * 3, cz = fcc[1] + (r() - 0.5) * 3;
      if (vnoise(cx * 0.09, cz * 0.09, 21) < 0.58 || r() < 0.35) continue;
      if (!placeOK(cx, cz, 0.45, null, { anyOwner: true, slope: 1.2 }) || onWorn(cx, cz) || (road && road[cellIdx(cx, cz)])) continue;
      var fc = FL[Math.floor(r() * FL.length)], m = 5 + Math.floor(r() * 7), gg = gOf(cx, cz);
      for (var q = 0; q < m; q++) { var a = r() * 6.283, d = Math.sqrt(r()) * 0.5, qx = cx + Math.cos(a) * d, qz = cz + Math.sin(a) * d; wildFlower(gg, qx, qz, hAt(qx, qz), 0.12 + r() * 0.16, fc, r); }
      grassTuft(gg, cx, cz, hAt(cx, cz), 6, 0.12, 0.24, GRASS[0], r);
      nFl++;
    }
    /* signposts where roads cross: at a corner of the crossing, an arm down each road */
    var posts = [], nPost = 0;
    if (road) for (var ck = 0; ck < road.length; ck++) {
      if (!road[ck] || nPost >= 8) continue;
      var cx0 = ck % W.res, cz0 = (ck - cx0) / W.res, arms = [];
      [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) { var k2 = (cz0 + d[1]) * W.res + cx0 + d[0]; if (road[k2]) arms.push(Math.atan2(d[0], d[1])); });
      if (arms.length < 3) continue;
      var cc = cellCenter(ck);
      if (posts.some(function (q) { return Math.hypot(q[0] - cc[0], q[1] - cc[1]) < 14; })) continue;
      var done = false;
      [[1, 1], [-1, 1], [1, -1], [-1, -1]].forEach(function (q) {
        if (done) return;
        var px = cc[0] + q[0] * 2.45, pz = cc[1] + q[1] * 2.45;
        if (!placeOK(px, pz, 0.25, null, { anyOwner: true, slope: 0.8 })) return;
        var py = groundMin([[px, pz], [px + 0.1, pz], [px, pz + 0.1]]) - 0.05;
        K.signpost(gOf(px, pz), F(px, py, pz, 0), arms.slice(0, 3));
        claim(px, pz, 0.35); solid(px, pz, 0.12); posts.push([px, pz]); nPost++; done = true;
      });
    }
    /* THE FOREST'S EDGE: under the trees near the town - ferns, a bush, mushrooms by the roots,
     * now and then a mossy fallen log or a few stones; only on open ground */
    var trees = (S.sim && S.sim.trees) || [], nUnder = 0, fernCol = [lin(0x4F7A36), lin(0x5C8A3E), lin(0x456E30)];
    for (var ti = 0; ti < trees.length && nUnder < 320; ti++) {
      var tr = trees[ti]; if (!tr || !tr.alive) continue;
      var near = false; for (var li = 0; li < list.length && !near; li++) if (Math.hypot(list[li].x - tr.x, list[li].z - tr.z) < 60) near = true;
      if (!near) continue;
      var tr2 = rngFrom(hashStr('under:' + ti) ^ seed); if (tr2() < 0.35) continue;
      var gg2 = gOf(tr.x, tr.z), sc = tr.scale || 1, did = false;
      for (var q2 = 0; q2 < 3; q2++) {
        var a2 = tr2() * 6.283, d2 = (0.9 + tr2() * 1.3) * sc, ux = tr.x + Math.cos(a2) * d2, uz = tr.z + Math.sin(a2) * d2;
        if (!placeOK(ux, uz, 0.35, null, { free: true, slope: 1.2 })) continue;
        var uy = hAt(ux, uz) - 0.02, roll = tr2();
        if (roll < 0.5) fern(gg2, ux, uz, uy, 0.8 + tr2() * 0.5, pick(fernCol, tr2), tr2);
        else if (roll < 0.72) gg2.leafBall(F(ux, uy, uz, 0), 0, 0.22, 0, 0.32, 0.26, 0.3, pick([C.hedge, C.leafDark, C.leaf], tr2), 0.25);
        else if (roll < 0.86) { for (var mu = 0; mu < 3; mu++) { var mx = ux + (tr2() - 0.5) * 0.3, mz = uz + (tr2() - 0.5) * 0.3, my = hAt(mx, mz); gg2.cyl(F(mx, my - 0.01, mz, 0), 0, 0, 0, 0.015, 0.018, 0.06, 5, lin(0xE8E0D0), lin(0xE8E0D0)); gg2.blob(F(mx, my + 0.06, mz, 0), 0, 0, 0, 0.045, 0.025, 0.045, pick([lin(0xA0522D), lin(0xC8B08A), lin(0x8B3A2A)], tr2), 0); } }
        else if (roll < 0.93) { var lf2 = F(ux, uy + 0.1, uz, tr2() * 6.28); gg2.log(lf2, 0, 0.05, 0, 0.13, 1.4 + tr2() * 0.6, C.bark, C.cut); gg2.blob(lf2, 0.2, 0.17, 0, 0.35, 0.05, 0.1, lin(0x5C7A34), 0.3); }
        else for (var ro = 0; ro < 3; ro++) gg2.blob(F(ux + (tr2() - 0.5) * 0.6, uy, uz + (tr2() - 0.5) * 0.6, tr2() * 6.28), 0, 0, 0, 0.14 + tr2() * 0.12, 0.09 + tr2() * 0.06, 0.12 + tr2() * 0.1, pick([C.stone, C.stoneDark, lin(0x9A968E)], tr2), 0.25);
        did = true;
      }
      if (did) nUnder++;
    }
    st.undergrowth = nUnder;
    st.grass = nT; st.tallGrass = nTall; st.clover = nClover; st.wildflowers = nFl; st.worn = nWorn; st.signposts = nPost; st.postAt = posts;
  }
  /* ---------------------------------------------------------------------
   * TOOLS OF THE TRADE: every villager at work carries the tool of their job in the right
   * hand - it rides the arm, so it swings with the stride and rises with the work. Put down
   * while carrying a load, eating, talking, sitting or asleep. Drawn in the arm's own space
   * (hand at x .217, y -.337), one instanced mesh per tool.
   * ------------------------------------------------------------------- */
  var ROLE_TOOL = { woodcutter: 'axe', farmer: 'hoe', quarryman: 'pick', miner: 'pick', stonemason: 'mallet', builder: 'hammer', smith: 'hammer', sawyer: 'saw', fisher: 'rod', guard: 'spear', baker: 'basket', trader: 'basket', innkeep: 'tankard' };
  var TOOLS = { meshes: null, n: {}, next: 0 };
  /* THE CLOTHES OF THE TRADE: worn on the body (its own space: feet at 0, head at y 1.01, +z forward) */
  var ROLE_WEAR = { farmer: ['hatStraw'], guard: ['helm'], baker: ['capWhite', 'apronWhite'], innkeep: ['apronWhite'], smith: ['apronLeather'], fisher: ['hatFisher'],
    builder: ['capLeather'], stonemason: ['capLeather'], quarryman: ['capLeather'], miner: ['capLeather'], trader: ['hatFeather'], sawyer: ['capLeather'] };
  function toolsBuild() {
    var IM = lifeFindIM(), T = S.T, E = window.__engine; if (!IM || !T || !S.br || !S.br.sharedMat || !E) return false;
    var mat = S.br.sharedMat.clone(); mat.onBeforeCompile = function () {}; mat.customProgramCacheKey = function () { return 'tc-village-plain'; };
    var H = [0.217, -0.337, 0.03];
    function nz(v) { var l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; }
    function at(d, a, off) { off = off || [0, 0, 0]; return [H[0] + d[0] * a + off[0], H[1] + d[1] * a + off[1], H[2] + d[2] * a + off[2]]; }
    var fwd = nz([0, -0.35, 1]), up = nz([0, 1, 0.18]), wood = lin(0x7A5A38), iron = C.iron, out = {}, F0 = F(0, 0, 0, 0);
    var make = {
      axe: function (g) { g.beam(at(fwd, -0.08), at(fwd, 0.5), 0.035, wood); g.beam(at(fwd, 0.4, [0, -0.02, 0]), at(fwd, 0.4, [0, 0.12, 0.02]), 0.05, iron); },
      pick: function (g) { g.beam(at(fwd, -0.08), at(fwd, 0.5), 0.035, wood); g.beam(at(fwd, 0.47, [0, -0.13, -0.03]), at(fwd, 0.47, [0, 0.13, 0.03]), 0.03, iron); },
      hoe: function (g) { g.beam(at(fwd, -0.25), at(fwd, 0.62), 0.03, wood); g.beam(at(fwd, 0.6), at(fwd, 0.6, [0, -0.12, 0.03]), 0.05, iron); },
      hammer: function (g) { g.beam(at(fwd, -0.05), at(fwd, 0.28), 0.03, wood); g.beam(at(fwd, 0.27, [0, -0.06, 0]), at(fwd, 0.27, [0, 0.06, 0]), 0.055, iron); },
      mallet: function (g) { g.beam(at(fwd, -0.05), at(fwd, 0.26), 0.03, wood); g.beam(at(fwd, 0.27, [0, -0.07, 0]), at(fwd, 0.27, [0, 0.07, 0]), 0.09, lin(0x9A7A50)); },
      saw: function (g) { g.beam(at(fwd, -0.06), at(fwd, 0.06), 0.045, wood); var a = at(fwd, 0.06), b = at(fwd, 0.5); g.card([a[0], a[1] + 0.05, a[2]], [b[0], b[1] + 0.03, b[2]], [b[0], b[1] - 0.03, b[2]], [a[0], a[1] - 0.06, a[2]], lin(0xA8ACB0)); },
      rod: function (g) { var d = nz([0, 0.55, 1]); g.beam(at(d, -0.12), at(d, 1.25), 0.022, wood); g.beam(at(d, 1.25), at(d, 1.25, [0, -0.55, 0.05]), 0.006, lin(0xD8D0C0)); },
      spear: function (g) { g.beam(at(up, -0.45), at(up, 1.15), 0.035, wood); g.beam(at(up, 1.15), at(up, 1.32), 0.05, iron); },
      basket: function (g) { K.basket(g, F(H[0], H[1] - 0.2, H[2] + 0.1, 0), 0, 0, 0, 0.13, C.bread, function () { return 0.5; }); g.beam([H[0], H[1] + 0.02, H[2]], [H[0], H[1] - 0.1, H[2] + 0.1], 0.015, C.rope); },
      tankard: function (g) { g.cyl(F(H[0], H[1] - 0.12, H[2] + 0.08, 0), 0, 0, 0, 0.045, 0.04, 0.12, 7, lin(0x9A7A4A), lin(0xF2EEE2)); }
    };
    var straw = lin(0xC9A55A), band = lin(0x5A4430), white = lin(0xEFE9DC), leather = lin(0x6A4A2E), oil = lin(0x7A6A42);
    function apron(g, col) { var a = [-0.13, 0.78, 0.135], b = [0.13, 0.78, 0.135], c = [0.15, 0.4, 0.215], d = [-0.15, 0.4, 0.215]; g.card(a, b, c, d, col); g.beam([-0.15, 0.79, 0.12], [0.15, 0.79, 0.12], 0.02, shade(col, 0.7)); }
    var wear = {
      hatStraw: function (g) { g.cyl(F0, 0, 1.13, 0, 0.27, 0.25, 0.025, 9, straw, shade(straw, 1.08)); g.cyl(F0, 0, 1.15, 0, 0.13, 0.11, 0.1, 8, straw, shade(straw, 1.1)); g.cyl(F0, 0, 1.15, 0, 0.135, 0.135, 0.025, 8, band, band, true); },
      helm: function (g) { g.cyl(F0, 0, 1.09, 0, 0.22, 0.21, 0.025, 9, lin(0x6E7076), lin(0x8A8C92)); g.blob(F0, 0, 1.12, 0, 0.15, 0.11, 0.15, lin(0x7C7E84), 0); },
      capWhite: function (g) { g.blob(F0, 0, 1.16, -0.01, 0.15, 0.1, 0.15, white, 0.12); g.cyl(F0, 0, 1.08, 0, 0.145, 0.145, 0.05, 8, white, white, true); },
      apronWhite: function (g) { apron(g, white); },
      apronLeather: function (g) { apron(g, leather); },
      hatFisher: function (g) { g.cyl(F0, 0, 1.1, 0, 0.21, 0.24, 0.05, 9, oil, shade(oil, 1.08)); g.blob(F0, 0, 1.14, 0, 0.14, 0.09, 0.14, oil, 0); },
      capLeather: function (g) { g.blob(F0, 0, 1.11, -0.01, 0.155, 0.08, 0.155, leather, 0.05); },
      hatFeather: function (g) { g.cyl(F0, 0, 1.11, 0, 0.17, 0.16, 0.06, 8, lin(0x4A5A6A), lin(0x5A6A7A)); g.card([0.12, 1.15, -0.02], [0.13, 1.15, -0.06], [0.2, 1.36, -0.12], [0.19, 1.37, -0.08], lin(0xD9C9A0)); }
    };
    Object.keys(wear).forEach(function (k) { make[k] = wear[k]; });
    Object.keys(make).forEach(function (k) {
      var g = new G(); make[k](g);
      var im = new IM(geoOf(g), mat, 220); im.name = 'tc_tool_' + k; im.frustumCulled = false; im.castShadow = true; im.count = 0;
      E.scene.add(im); out[k] = im; TOOLS.n[k] = 0;
    });
    TOOLS.meshes = out; return true;
  }
  window.__tcTools = {
    put: function (o, m4, hide, body, away) {
      if (!TOOLS.meshes) { var now = performance.now(); if (now < TOOLS.next) return; TOOLS.next = now + 2000; if (!safe(toolsBuild, false)) return; }
      var wr = body && !away && ROLE_WEAR[o.role];
      if (wr) for (var w = 0; w < wr.length; w++) { var wm = TOOLS.meshes[wr[w]], wi = TOOLS.n[wr[w]]; if (wm && wi < 220) { wm.setMatrixAt(wi, body); TOOLS.n[wr[w]] = wi + 1; } }
      if (hide) return;
      var k = ROLE_TOOL[o.role]; if (!k) return;
      var im = TOOLS.meshes[k], i = TOOLS.n[k]; if (!im || i >= 220) return;
      im.setMatrixAt(i, m4); TOOLS.n[k] = i + 1;
    },
    end: function () {
      if (!TOOLS.meshes) return;
      for (var k in TOOLS.meshes) { var im = TOOLS.meshes[k]; im.count = TOOLS.n[k]; im.instanceMatrix.needsUpdate = true; TOOLS.n[k] = 0; }
    }
  };
  /* ---------------------------------------------------------------------
   * THE FIELDS: a farm's beds are sown thick. Along both sides of every ridge the crop stands in
   * close rows, and it GROWS with the farm: green shoots just through the soil, then knee-high
   * blades, then tall stalks turning gold, then the ripe crop with its heavy ears - until the
   * harvest takes it and the beds lie bare again. Four drawings per farm, the right one shown;
   * all in the sway layer, so the wheat moves in waves with the wind.
   * ------------------------------------------------------------------- */
  var CROPS = { list: [] };
  var CROP_STAGE = [
    { blades: 2, h0: 0.07, h1: 0.14, w: 0.024, cols: [[0.27, 0.55, 0.11], [0.3, 0.58, 0.13]], ear: false },
    { blades: 3, h0: 0.24, h1: 0.4, w: 0.03, cols: [[0.2, 0.44, 0.09], [0.24, 0.48, 0.1]], ear: false },
    { blades: 4, h0: 0.55, h1: 0.74, w: 0.026, cols: [[0.4, 0.45, 0.12], [0.46, 0.44, 0.12], [0.34, 0.44, 0.11]], ear: true, earCol: [0.5, 0.48, 0.15] },
    { blades: 4, h0: 0.7, h1: 0.9, w: 0.026, cols: [lin(0xB9903C), lin(0xC9A04A), lin(0xD0A850)], ear: true, earCol: lin(0xE2C268) }
  ];
  function cropClump(g, x, z, y, sp, r) {
    for (var i = 0; i < sp.blades; i++) {
      var a = r() * 6.283, lean = 0.02 + r() * (sp.ear ? 0.06 : 0.1), hh = sp.h0 + r() * (sp.h1 - sp.h0), w = sp.w * (0.8 + r() * 0.4);
      var bx = x + (r() - 0.5) * 0.06, bz = z + (r() - 0.5) * 0.06, px = -Math.sin(a) * w, pz = Math.cos(a) * w;
      var tip = [bx + Math.cos(a) * lean, y + hh, bz + Math.sin(a) * lean], c = pick(sp.cols, r);
      g.tri([bx - px, y - 0.02, bz - pz], [bx + px, y - 0.02, bz + pz], tip, c);
      g.tri([bx + px, y - 0.02, bz + pz], [bx - px, y - 0.02, bz - pz], tip, shade(c, 0.9));
      if (sp.ear) {
        /* the ear: a slim head at the top of the stalk, nodding a little */
        var e0 = [tip[0] - px * 0.2, tip[1] - 0.02, tip[2] - pz * 0.2], e1 = [tip[0] + Math.cos(a) * 0.05, tip[1] + 0.1, tip[2] + Math.sin(a) * 0.05];
        var ew = 0.03, ex = -Math.sin(a) * ew, ez = Math.cos(a) * ew;
        g.quad([e0[0] - ex, e0[1], e0[2] - ez], [e0[0] + ex, e0[1], e0[2] + ez], [e1[0] + ex * 0.4, e1[1], e1[2] + ez * 0.4], [e1[0] - ex * 0.4, e1[1], e1[2] - ez * 0.4], sp.earCol);
        g.quad([e0[0] + ex, e0[1], e0[2] + ez], [e0[0] - ex, e0[1], e0[2] - ez], [e1[0] - ex * 0.4, e1[1], e1[2] - ez * 0.4], [e1[0] + ex * 0.4, e1[1], e1[2] + ez * 0.4], shade(sp.earCol, 0.88));
      }
    }
  }
  function cropsBuild(list, seed, st) {
    CROPS.list = [];
    list.forEach(function (R) {
      if (R.type !== 'farm' || !R.b) return;
      var meshes = [];
      CROP_STAGE.forEach(function (sp, si) {
        var r = rngFrom(hashStr(R.id + ':crop') ^ seed), g = new G(), L = g.leaf = new G(); L.sw = []; L.noCraft = true;
        [-4, 0, 4].forEach(function (s) {
          [-4, 0, 4].forEach(function (t) {
            /* the bed's top, as the engine raised it: its highest ground plus a hand's breadth */
            var top = -1e9;
            [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [1, 0], [0, 1], [-1, 0]].forEach(function (q) { var w = toWorld(R, s + 1.7 * q[0], t + 1.7 * q[1]); top = Math.max(top, hAt(w[0], w[1])); });
            var y = top + 0.24 + 0.15;
            [-0.95, 0, 0.95].forEach(function (rz) {
              [-0.11, 0.11].forEach(function (row) {
                for (var k = 0; k < 14; k++) {
                  var lx = s - 1.32 + k * 2.64 / 13 + (r() - 0.5) * 0.05, lz = t + rz + row + (r() - 0.5) * 0.04, w = toWorld(R, lx, lz);
                  g.swayBase = y; cropClump(g, w[0], w[1], y, sp, r); g.swayBase = undefined;
                }
              });
            });
          });
        });
        if (!L.p.length) return;
        var m = toMesh(L); m.name = 'tc_crop'; m.visible = false; m.castShadow = si >= 2; m.receiveShadow = true;
        S.group.add(m); S.meshes.push(m); meshes[si] = m;
        st.tris += L.p.length / 9;
      });
      CROPS.list.push({ b: R.b, meshes: meshes, stage: -2 });
    });
    window.__tcCropsOn = CROPS.list.length > 0;
    st.fields = CROPS.list.length;
  }
  function cropsFrame() {
    for (var i = 0; i < CROPS.list.length; i++) {
      var c = CROPS.list[i], b = c.b, gr = b.growth || 0;
      var sg = b.state !== 'complete' ? -1 : (b.yieldStock > 0 || gr >= 1) ? 3 : gr < 0.04 ? -1 : gr < 0.3 ? 0 : gr < 0.62 ? 1 : 2;
      if (sg === c.stage) continue;
      c.stage = sg;
      for (var k = 0; k < c.meshes.length; k++) if (c.meshes[k]) c.meshes[k].visible = k === sg;
    }
  }
  function petsFrame(dt, now, cam) {
    var night = LIFE.night, D = LIFE.dummy;
    /* dogs: trot from haunt to haunt, sniff about, sit and lie down; they never pass through
     * walls or props (the engine's own collision moves them) */
    (LIFE.dogs || []).forEach(function (d, i) {
      d.t -= dt;
      if (d.state === 'rest' && d.t < 0) {
        var hs = LIFE.haunts.filter(function (h) { var dd = Math.hypot(h[0] - d.x, h[1] - d.z); return dd > 3 && dd < 26; });
        if (hs.length && !night) { var h = hs[Math.floor(Math.random() * hs.length)]; d.tx = h[0] + (Math.random() - 0.5) * 1.5; d.tz = h[1] + (Math.random() - 0.5) * 1.5; d.state = Math.random() < 0.3 ? 'sniff' : 'trot'; d.t = 25; }
        else d.t = 4 + Math.random() * 6;
      }
      var speed = d.state === 'trot' ? 1.35 : d.state === 'sniff' ? 0.45 : 0;
      if (speed) {
        var dx = d.tx - d.x, dz = d.tz - d.z, L = Math.hypot(dx, dz);
        if (L < 0.3 || d.t < 0) { d.state = 'rest'; d.t = 3 + Math.random() * 10; d.pose = Math.random() < 0.45 ? 1 : Math.random() < 0.5 ? 2 : 0; }
        else {
          var want = Math.atan2(-dz, dx), dd = Math.atan2(Math.sin(want - d.yaw), Math.cos(want - d.yaw));
          d.yaw += Math.max(-4 * dt, Math.min(4 * dt, dd));
          var step = Math.min(L, speed * dt), mx = Math.cos(d.yaw) * step, mz = -Math.sin(d.yaw) * step;
          var m = safe(function () { return S.sim.moveWithCollision(d.x, d.z, mx, mz, 0.22); }, null) || { x: d.x + mx, z: d.z + mz };
          var moved = Math.hypot(m.x - d.x, m.z - d.z);
          if (moved < step * 0.25) { d.stuck = (d.stuck || 0) + dt; if (d.stuck > 0.8) { d.state = 'rest'; d.t = 1; d.stuck = 0; } }
          else d.stuck = 0;
          d.x = m.x; d.z = m.z; d.roll += moved;
        }
      }
      var far = Math.hypot(d.x - cam.x, d.z - cam.z) > 110;
      d.grp.visible = !far; if (far) return;
      var moving = speed > 0 && d.state !== 'rest';
      d.poseT += ((moving ? 0 : d.pose) - d.poseT) * Math.min(1, dt * 3);
      var sit = d.pose === 1 && !moving ? Math.min(1, d.poseT) : 0, lie = d.pose === 2 && !moving ? Math.min(1, d.poseT / 2) : 0;
      d.grp.position.set(d.x, standY(d.x, d.z) - 0.01 - lie * 0.17 - sit * 0.05, d.z);
      d.grp.rotation.set(0, d.yaw, sit * 0.45 + (d.state === 'sniff' ? -0.12 : 0));
      var ph = d.roll / 0.55 * Math.PI * 2, amp = moving ? 1 : 0;
      var offs = [0, Math.PI, Math.PI, 0];
      d.legs.forEach(function (l, k) {
        l.rotation.z = amp * Math.sin(ph + offs[k]) * (d.state === 'trot' ? 0.55 : 0.3) + (k >= 2 ? -sit * 1.3 : 0) + lie * (k < 2 ? 1.35 : -1.35);
      });
      d.tail.rotation.x = Math.sin(now / (moving || sit ? 90 : 400) + i) * (moving || sit ? 0.6 : 0.2);
      d.body.position.y = moving ? Math.abs(Math.sin(ph)) * 0.025 : 0;
    });
    /* cats: sit on a doorstep, swish the tail, look about; now and then stroll to another door */
    (LIFE.cats || []).forEach(function (c, i) {
      c.t -= dt; c.ph += dt;
      if (c.state === 'sit' && c.t < 0 && LIFE.doors && LIFE.doors.length > 1) {
        var opts = LIFE.doors.filter(function (h) { var dd = Math.hypot(h[0] - c.x, h[1] - c.z); return dd > 2 && dd < 18; });
        if (opts.length) { var h = opts[Math.floor(Math.random() * opts.length)]; c.tx = h[0]; c.tz = h[1]; c.tyaw = h[2]; c.state = 'walk'; }
        else c.t = 20;
      }
      if (c.state === 'walk') {
        var dx = c.tx - c.x, dz = c.tz - c.z, L = Math.hypot(dx, dz);
        if (L < 0.15) { c.state = 'sit'; c.t = 20 + Math.random() * 40; c.yaw = c.tyaw + (Math.random() - 0.5); }
        else {
          var want = Math.atan2(-dz, dx); c.yaw += Math.atan2(Math.sin(want - c.yaw), Math.cos(want - c.yaw)) * Math.min(1, dt * 6);
          var step = Math.min(L, 0.7 * dt), m = safe(function () { return S.sim.moveWithCollision(c.x, c.z, Math.cos(c.yaw) * step, -Math.sin(c.yaw) * step, 0.12); }, null) || { x: c.x + Math.cos(c.yaw) * step, z: c.z - Math.sin(c.yaw) * step };
          if (Math.hypot(m.x - c.x, m.z - c.z) < step * 0.2) { c.state = 'sit'; c.t = 10; }
          c.x = m.x; c.z = m.z;
        }
      }
      var far = Math.hypot(c.x - cam.x, c.z - cam.z) > 90;
      c.grp.visible = !far; if (far) return;
      var walking = c.state === 'walk';
      c.grp.position.set(c.x, standY(c.x, c.z) - 0.005 + (walking ? Math.abs(Math.sin(c.ph * 9)) * 0.012 : 0), c.z);
      c.grp.rotation.y = c.yaw + (walking ? 0 : Math.sin(c.ph * 0.3 + i) * 0.4);
      c.body.rotation.z = walking ? -0.35 : 0;                          /* walking: body level, sitting: upright */
      c.tail.rotation.x = Math.sin(c.ph * (walking ? 3 : 1.3) + i) * 0.5;
    });
    /* butterflies flit over the flowers by day; bees hum round the hives */
    if (LIFE.flyIM) {
      LIFE.flies.forEach(function (b, k) {
        b.ph += dt * b.sp;
        var x = b.cx + Math.sin(b.ph * 0.9) * b.rad + Math.sin(b.ph * 2.3) * 0.15, z = b.cz + Math.cos(b.ph * 0.7) * b.rad, y = b.cy + 0.45 + Math.sin(b.ph * 1.7) * 0.25 + (night ? -50 : 0);
        /* the two wings beat together, one up as the other comes up from the far side */
        var flap = Math.sin(now / 45 + k * 1.7) * 0.9;
        D.rotation.order = 'YXZ'; D.position.set(x, y, z); D.scale.set(1, 1, 1);
        D.rotation.set(-flap, b.ph * 0.8, 0); D.updateMatrix(); LIFE.flyIM.setMatrixAt(k, D.matrix);
        D.rotation.set(flap, b.ph * 0.8, 0); D.updateMatrix(); LIFE.flyIM2.setMatrixAt(k, D.matrix);
      });
      LIFE.flyIM.instanceMatrix.needsUpdate = true; LIFE.flyIM2.instanceMatrix.needsUpdate = true;
    }
    if (LIFE.beeIM) {
      LIFE.bees.forEach(function (b, k) {
        b.ph += dt * b.sp;
        var x = b.cx + Math.sin(b.ph) * b.rad + Math.sin(b.ph * 3.1) * 0.08, z = b.cz + Math.cos(b.ph * 1.3) * b.rad, y = b.cy + 0.2 + Math.sin(b.ph * 2.1) * 0.25 + (night ? -50 : 0);
        D.position.set(x, y, z); D.rotation.set(0, b.ph * 2, 0); D.scale.set(1, 1, 1); D.updateMatrix();
        LIFE.beeIM.setMatrixAt(k, D.matrix);
      });
      LIFE.beeIM.instanceMatrix.needsUpdate = true;
    }
  }

  function lifeAt(c, s) {
    var i = 1; while (i < c.cum.length - 1 && c.cum[i] < s) i++;
    var a = c.pts[i - 1], b = c.pts[i], L = c.cum[i] - c.cum[i - 1] || 1, t = Math.max(0, Math.min(1, (s - c.cum[i - 1]) / L));
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }
  function lifeFrame(now) {
    requestAnimationFrame(lifeFrame);
    var dt = Math.min(0.1, (now - (LIFE.last || now)) / 1000); LIFE.last = now;
    WIND.value += dt;
    if (!LIFE.group || document.hidden || !dt) return;
    var cam = safe(function () { return window.__engine.strategicCamera.camera.position; }, null); if (!cam) return;
    var rh = W.rH || hAt, D = LIFE.dummy, i;
    LIFE.night = safe(function () { return window.__engine.sky.state.night > 0.5; }, false);
    safe(function () { lifeSound(cam, now); });
    safe(function () { birdDraw(dt, cam); });
    safe(function () { keeperFrame(dt, now, cam); });
    safe(function () { petsFrame(dt, now, cam); });
    safe(function () { sheepFrame(dt, now, cam); });
    safe(cropsFrame);
    /* hens: pick a spot near home, strut to it, peck a while */
    if (LIFE.im) {
      var near = false;
      for (i = 0; i < LIFE.hens.length; i++) {
        var h = LIFE.hens[i], dist = Math.hypot(h.x - cam.x, h.z - cam.z);
        if (dist < 140) near = true; else continue;
        h.t -= dt; h.ph += dt;
        if (h.mode === 0) {
          var dx = h.tx - h.x, dz = h.tz - h.z, L = Math.hypot(dx, dz);
          if (L < 0.05 || h.t < 0) { h.mode = 1; h.t = 1.5 + Math.random() * 3; }
          else { var sp = Math.min(L, 0.42 * dt); h.x += dx / L * sp; h.z += dz / L * sp; var want2 = Math.atan2(dx, dz), d = Math.atan2(Math.sin(want2 - h.yaw), Math.cos(want2 - h.yaw)); h.yaw += d * Math.min(1, dt * 8); }
        } else if (h.t < 0 && !LIFE.night) {
          /* walk home or to one of its checked spots (always via home, so never through a wall) */
          var atHome = Math.hypot(h.x - h.hx, h.z - h.hz) < 0.05, sp2 = h.spots.length ? h.spots[Math.floor(Math.random() * h.spots.length)] : null;
          if (atHome && sp2) { h.tx = sp2[0]; h.tz = sp2[1]; } else { h.tx = h.hx; h.tz = h.hz; }
          h.mode = 0; h.t = 8; if (atHome && !sp2) { h.mode = 1; h.t = 2 + Math.random() * 3; }
        }
        D.rotation.order = 'YXZ'; D.scale.set(1, 1, 1);
        D.position.set(h.x, hAt(h.x, h.z) - 0.02 + (h.mode === 0 ? Math.abs(Math.sin(h.ph * 14)) * 0.018 : 0), h.z);
        D.rotation.set(h.mode === 1 && !LIFE.night ? Math.max(0, Math.sin(h.ph * 9)) * 0.55 : 0, h.yaw, 0);
        D.updateMatrix(); LIFE.im.setMatrixAt(i, D.matrix);
      }
      if (near) LIFE.im.instanceMatrix.needsUpdate = true;
    }
    /* carts: each carter thinks and drives every frame (near or far, so nobody ever jumps);
     * only the ones near the camera are posed and drawn */
    for (i = 0; i < LIFE.carts.length; i++) {
      var c = LIFE.carts[i];
      cartStep(c, dt);
      var far = Math.hypot(c.hx - cam.x, c.hz - cam.z) > 170;
      c.grp.visible = c.hg.visible = !far;
      if (far) continue;
      /* the horse on the ground, pitched to the slope under its hooves */
      var hcx = Math.cos(c.hyaw), hcz = -Math.sin(c.hyaw);
      var yH = rh(c.hx, c.hz), yHf = rh(c.hx + hcx * 0.45, c.hz + hcz * 0.45), yHb = rh(c.hx - hcx * 0.45, c.hz - hcz * 0.45);
      c.hg.position.set(c.hx, Math.max(yH, (yHf + yHb) / 2) - 0.02, c.hz);
      c.hg.rotation.set(0, c.hyaw, Math.atan2(yHf - yHb, 0.9));
      /* the cart: axle on the road, nose up or down toward the collar it hangs from */
      var cdx = Math.cos(c.cyaw), cdz = -Math.sin(c.cyaw), gx = c.ax + cdx * 0.1, gz = c.az + cdz * 0.1;
      /* both wheels stand on the ground: height from the two wheel contacts, a roll across a
       * slope, and a pitch toward the collar it hangs from */
      var sxw = -cdz * 0.4, szw = cdx * 0.4;
      var yL = rh(c.ax + sxw, c.az + szw), yR = rh(c.ax - sxw, c.az - szw), yA = (yL + yR) / 2, yC = rh(c.colX, c.colZ);
      c.grp.position.set(gx, yA + 0.005, gz);
      c.grp.rotation.set(Math.atan2(yR - yL, 0.8), c.cyaw, Math.atan2(yC - yA, 2.3));
      c.wheels[0].rotation.z = c.wheels[1].rotation.z = -c.aroll / 0.3;
      /* THE WALK: a four-beat walk, one stride per ~1.25 m; it eases to a stand as the cart stops */
      var moving = c.v > 0.05, ph = c.hroll / 1.25 * Math.PI * 2;
      c.amp = (c.amp || 0) + ((moving ? Math.min(1, c.v / 0.6) : 0) - (c.amp || 0)) * Math.min(1, dt * 5);
      var offs = [Math.PI * 0.5, Math.PI * 1.5, 0, Math.PI];          /* FL, FR, HL, HR */
      for (var li = 0; li < 4; li++) {
        var sw = Math.sin(ph + offs[li]);
        c.legs[li].rotation.z = sw * 0.42 * c.amp;
        c.legs[li].position.y = 0.66 + Math.max(0, Math.cos(ph + offs[li])) * 0.035 * c.amp;
      }
      c.horse.position.y = Math.abs(Math.sin(ph * 2)) * 0.018 * c.amp;
      c.horse.rotation.z = Math.sin(ph * 2) * 0.015 * c.amp;
      /* standing, the horse shifts its weight and swishes its tail now and then */
      c.tail.rotation.x = Math.sin(now / 700 + i) * (0.18 + (1 - c.amp) * 0.12) + Math.sin(ph) * 0.12 * c.amp;
    }
  }  requestAnimationFrame(lifeFrame);

  /* THE CART'S VOICE — soft synthesised hoof clops for the one nearest moving cart, only
   * when the camera is close; follows the game's mute and volume. No files, nothing that
   * stacks: one voice at most, quiet, with a rare wooden creak from the game's own (throttled)
   * sample bank. */
  var VOICE = { ctx: null, out: null, noise: null, next: 0, creakAt: 0 };
  function voiceGain() {
    var A = window.__tcAudio; if (!A || !A.unlocked) return 0;
    if (safe(function () { return A.effectiveMuted(); }, false)) return 0;
    var s = safe(function () { return A.settings(); }, null) || {};
    return (s.master == null ? 0.55 : s.master) * (s.sfx == null ? 0.5 : s.sfx);
  }
  function voiceInit() {
    if (VOICE.ctx) return VOICE.ctx.state === 'running';
    var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return false;
    VOICE.ctx = new AC(); VOICE.out = VOICE.ctx.createGain(); VOICE.out.connect(VOICE.ctx.destination);
    var n = VOICE.ctx.sampleRate * 0.05, buf = VOICE.ctx.createBuffer(1, n, VOICE.ctx.sampleRate), d = buf.getChannelData(0);
    for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
    VOICE.noise = buf;
    return false;
  }
  ['pointerdown', 'keydown'].forEach(function (ev) { window.addEventListener(ev, function () { safe(function () { voiceInit(); if (VOICE.ctx.state !== 'running') VOICE.ctx.resume(); }); }, { capture: true, passive: true }); });
  function clop(gain, pan, pitch) {
    var c = VOICE.ctx, t = c.currentTime;
    var src = c.createBufferSource(); src.buffer = VOICE.noise; src.playbackRate.value = pitch;
    var bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1100 * pitch; bp.Q.value = 1.4;
    var g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0005, t + 0.07);
    var o = c.createOscillator(); o.frequency.setValueAtTime(210 * pitch, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.06);
    var og = c.createGain(); og.gain.setValueAtTime(gain * 0.6, t); og.gain.exponentialRampToValueAtTime(0.0005, t + 0.08);
    var pn = c.createStereoPanner ? c.createStereoPanner() : null;
    var dst = VOICE.out; if (pn) { pn.pan.value = pan; pn.connect(VOICE.out); dst = pn; }
    src.connect(bp); bp.connect(g); g.connect(dst); o.connect(og); og.connect(dst);
    src.start(t); o.start(t); o.stop(t + 0.1);
  }
  function lifeSound(cam, now) {
    if (!VOICE.ctx || VOICE.ctx.state !== 'running' || !LIFE.carts.length) return;
    var vol = voiceGain(); if (!vol) return;
    var best = null, bd = 1e9;
    LIFE.carts.forEach(function (c) { if (c.wait > 0 || c.parked || c.v < 0.15 || !c.grp.visible) return; var d = Math.hypot(c.grp.position.x - cam.x, c.grp.position.z - cam.z, (c.grp.position.y - cam.y) * 0.6); if (d < bd) { bd = d; best = c; } });
    if (!best || bd > 34 || now < VOICE.next) return;
    var near = Math.pow(1 - bd / 34, 1.6), yaw = safe(function () { return window.__engine.strategicCamera.cur.yaw || 0; }, 0);
    var dx = best.grp.position.x - cam.x, dz = best.grp.position.z - cam.z, pan = Math.max(-0.7, Math.min(0.7, (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / (bd + 1)));
    /* a walking horse: four beats a stride, a little uneven */
    clop(0.09 * vol * near, pan, 0.9 + Math.random() * 0.2);
    VOICE.beat = (VOICE.beat || 0) + 1;
    VOICE.next = now + (VOICE.beat % 2 ? 210 + Math.random() * 30 : 330 + Math.random() * 40);
    if (now > VOICE.creakAt && Math.random() < 0.02) {
      VOICE.creakAt = now + 15000;
      safe(function () { window.__tcAudio.play('boat_creak', { gain: 0.1 * near, rate: 1.35 + Math.random() * 0.2, pan: pan }); });
    }
  }

  /* ---------------------------------------------------------------------
   * THE DISTRICTS GROW A CHARACTER (v8.22) - every district the player marks
   * (tc_districts.js) is dressed for what it is and how far it has grown:
   * a woodcutters' clearing gets a log pile and a chopping block, a timber
   * camp sawhorses, a handcart and seasoning planks, a timber yard a laden
   * log cart; fields get haystacks, then stooks, a scarecrow and hedgerows
   * along the district's edge, then hives and a hay cart; and so on for
   * every kind. Everything stands on free ground inside the district, clear
   * of roads, works, plots, trees and every other prop, seated so nothing
   * floats or sinks, with a hitbox in the engine's collision system.
   * ------------------------------------------------------------------- */
  K.chopBlock = function (g, f, r) {
    g.cyl(f, 0, 0, 0, 0.26, 0.3, 0.46, 9, C.bark, C.cut);
    /* the axe left bitten into the block, and a few split billets */
    g.beam(P(f, 0.02, 0.46, 0.02), P(f, 0.28, 0.86, 0.12), 0.03, C.timber);
    g.box(F(P(f, 0.02, 0.44, 0.02)[0], f.y + 0.4, P(f, 0.02, 0.44, 0.02)[2], f.yaw + 0.4), 0, 0, 0, 0.05, 0.12, 0.16, C.iron, C.ironTop);
    for (var i = 0; i < 4; i++) { var a = r() * 6.28, d = 0.45 + r() * 0.2; g.log(partOn(f, Math.cos(a) * d, Math.sin(a) * d, r() * 6), 0, 0.06, 0, 0.06, 0.36, C.cut, C.cut); }
  };
  K.blockStack = function (g, f, r) {
    /* squared blocks from the face, stacked to dry: two courses, the top one stepped back */
    var cols = [C.stone, C.stoneDark, lin(0x9A968C)];
    for (var i = 0; i < 3; i++) g.box(f, -0.62 + i * 0.62, 0, 0, 0.56, 0.38, 0.5, pick(cols, r), C.stoneTop);
    for (var j = 0; j < 2; j++) g.box(f, -0.31 + j * 0.62, 0.38, 0.02, 0.56, 0.36, 0.46, pick(cols, r), C.stoneTop);
  };
  K.hoist = function (g, f, r) {
    /* a timber shear-legs over the face: two legs, a cross-tie, the rope and a block hanging */
    var apex = P(f, 0, 3.0, 0);
    g.beam(P(f, -0.9, 0, -0.3), apex, 0.09, C.timber); g.beam(P(f, 0.9, 0, -0.3), apex, 0.09, C.timber);
    g.beam(P(f, 0, 0, 0.9), apex, 0.08, C.timber);
    g.beam(P(f, -0.55, 1.2, -0.2), P(f, 0.55, 1.2, -0.2), 0.05, C.timber);
    g.beam(apex, P(f, 0, 1.05, 0.05), 0.02, C.rope);
    g.box(f, 0, 0.62, 0.05, 0.46, 0.42, 0.42, C.stone, C.stoneTop);
  };
  K.spoil = function (g, f, r) {
    /* a mine's spoil heap: broken rock, darker at the foot */
    g.blob(f, 0, 0.18, 0, 0.95, 0.42, 0.8, shade(C.ore, 0.72), 0.2);
    for (var i = 0; i < 10; i++) { var a = r() * 6.28, d = r() * 0.7; g.blob(f, Math.cos(a) * d, 0.3 + (0.7 - d) * 0.35, Math.sin(a) * d, 0.16 + r() * 0.1, 0.12, 0.14, shade(C.ore, 0.7 + r() * 0.4), 0.35); }
  };
  K.boat = function (g, f, r) {
    /* a small boat drawn up and turned over to keep the rain out, on two chocks */
    g.box(f, -0.6, 0, 0, 0.16, 0.18, 0.7, C.timber, C.timberTop); g.box(f, 0.6, 0, 0, 0.16, 0.18, 0.7, C.timber, C.timberTop);
    for (var i = 0; i < 9; i++) { var t = (i - 4) / 4, w = 0.62 * Math.sqrt(1 - t * t * 0.85); g.box(f, t * 1.15, 0.18, 0, 0.29, 0.34, w * 2, i % 2 ? C.wood : shade(C.wood, 0.9), shade(C.wood, 1.05)); }
    g.box(f, 0, 0.5, 0, 2.3, 0.06, 0.14, C.timber, C.timberTop);
  };
  /* a yard's levelled pad: on a slope the ground under a stack or a cart is dug level and trodden,
   * earth rather than grass - the prop stands on it, nothing floats and nothing is sunk */
  function seatPad(x, z, r) {
    var mx = -1e9, mn = 1e9, i, h;
    for (i = 0; i <= 8; i++) { var a = i / 8 * Math.PI * 2, d = i === 8 ? 0 : r; h = hAt(x + Math.cos(a) * d, z + Math.sin(a) * d); if (h > mx) mx = h; if (h < mn) mn = h; }
    if (mx - mn < 0.08) return (mx + mn) / 2;
    if (W.gOf) W.gOf(x, z).mound(x, z, r * 1.08, mx, lin(0x7C6246), 3);
    return mx;
  }
  function polyArea(p) { var a = 0; for (var i = 0, j = p.length - 1; i < p.length; j = i++) a += (p[j][0] + p[i][0]) * (p[j][1] - p[i][1]); return Math.abs(a / 2); }
  function inPoly(p, x, z) { var c = false; for (var i = 0, j = p.length - 1; i < p.length; j = i++) { var xi = p[i][0], zi = p[i][1], xj = p[j][0], zj = p[j][1]; if (((zi > z) !== (zj > z)) && (x < (xj - xi) * (z - zi) / (zj - zi) + xi)) c = !c; } return c; }
  var DPLAN = {
    lumber: function (put, L, n, r, on, pole) {
      for (var i = 0; i < n(1); i++) put(1.0, function (g, s) { K.logPile(g, on(s), 6 + Math.floor(r() * 4), 2.0); });
      put(0.55, function (g, s) { K.chopBlock(g, on(s), r); });
      if (L >= 2) {
        put(0.9, function (g, s) { K.sawhorse(g, on(s)); });
        put(0.9, function (g, s) { K.handcart(g, on(s), 'wood', r); });
        put(0.9, function (g, s) { K.planks(g, on(s)); });
        for (var j = 0; j < n(1); j++) put(1.0, function (g, s) { K.logPile(g, on(s), 5 + Math.floor(r() * 4), 2.0); });
      }
      if (L >= 3) {
        put(1.4, function (g, s) { K.cart(g, on(s), 'logs', r); });
        put(0.9, function (g, s) { K.planks(g, on(s)); });
        put(0.9, function (g, s) { K.sawhorse(g, on(s)); });
        put(0.55, function (g, s) { K.chopBlock(g, on(s), r); });
      }
    },
    quarry: function (put, L, n, r, on, pole) {
      for (var i = 0; i < n(1); i++) put(0.8, function (g, s) { K.stones(g, on(s), 6, r); });
      put(0.9, function (g, s) { K.blockStack(g, on(s), r); });
      if (L >= 2) {
        put(0.9, function (g, s) { K.blockStack(g, on(s), r); });
        put(0.9, function (g, s) { K.handcart(g, on(s), 'none', r); });
        for (var j = 0; j < n(1); j++) put(0.8, function (g, s) { K.stones(g, on(s), 8, r); });
      }
      if (L >= 3) {
        put(1.3, function (g, s) { K.hoist(g, on(s), r); });
        put(1.4, function (g, s) { K.cart(g, on(s), 'ore', r); });
        put(0.9, function (g, s) { K.blockStack(g, on(s), r); });
      }
    },
    mines: function (put, L, n, r, on, pole) {
      put(1.0, function (g, s) { K.spoil(g, on(s), r); });
      put(1.0, function (g, s) { K.oreCart(g, on(s), r); });
      if (L >= 2) {
        put(1.0, function (g, s) { K.logPile(g, on(s), 5, 1.6); });
        for (var j = 0; j < n(1); j++) put(1.0, function (g, s) { K.spoil(g, on(s), r); });
        put(0.4, function (g, s) { K.torch(g, pole(s), 1.6); });
      }
      if (L >= 3) {
        put(1.0, function (g, s) { K.oreCart(g, on(s), r); });
        put(0.5, function (g, s) { K.lanternPost(g, pole(s)); });
        put(0.6, function (g, s) { var f = on(s); K.barrel(g, f, 0, 0, 1); K.crate(g, f, 0.55, 0.1, 0.45, 0.3); });
      }
    },
    farmland: function (put, L, n, r, on, pole, edges) {
      for (var i = 0; i < n(1); i++) put(1.0, function (g, s) { K.haystack(g, on(s), r); });
      put(0.6, function (g, s) { var f = on(s); K.hay(g, f, 0, 0); K.hay(g, f, 0.75, 0.1); });
      if (L >= 2) {
        edges(0.5);
        put(0.5, function (g, s) { K.scarecrow(g, pole(s), r); });
        for (var j = 0; j < n(2); j++) put(0.9, function (g, s) { K.stooks(g, on(s), 2 + Math.floor(r() * 2), r); });
        put(0.6, function (g, s) { K.trough(g, on(s)); });
      }
      if (L >= 3) {
        edges(0.8);
        put(0.9, function (g, s) { K.beehives(g, on(s), 3); });
        put(1.4, function (g, s) { K.cart(g, on(s), 'hay', r); });
        put(0.85, function (g, s) { K.coop(g, on(s), r); });
      }
    },
    fishing: function (put, L, n, r, on, pole) {
      put(0.8, function (g, s) { K.rack(g, on(s), 'nets', r); });
      put(0.5, function (g, s) { var f = on(s); K.barrel(g, f, 0, 0, 1); K.barrel(g, f, 0.55, 0.1, 0.9); });
      if (L >= 2) {
        put(0.8, function (g, s) { K.rack(g, on(s), 'fish', r); });
        put(1.3, function (g, s) { K.boat(g, on(s), r); });
        put(0.6, function (g, s) { var f = on(s); K.crate(g, f, -0.3, 0, 0.5, 0.2); K.crate(g, f, 0.32, 0.05, 0.45, -0.3); });
      }
      if (L >= 3) {
        put(0.8, function (g, s) { K.rack(g, on(s), 'nets', r); });
        put(1.3, function (g, s) { K.boat(g, on(s), r); });
        put(0.5, function (g, s) { K.lanternPost(g, pole(s)); });
      }
    },
    market: function (put, L, n, r, on, pole) {
      put(0.6, function (g, s) { var f = on(s); K.crate(g, f, 0, 0, 0.45, 0.3); K.barrel(g, f, 0.5, 0.1, 0.9); });
      put(1.2, function (g, s) { K.stall(g, on(s), 'veg', r); });
      if (L >= 2) {
        put(1.2, function (g, s) { K.stall(g, on(s), pick(['bread', 'fish', 'pots', 'cloth', 'apples'], r), r); });
        put(0.5, function (g, s) { K.lanternPost(g, pole(s)); });
        put(0.6, function (g, s) { K.bench(g, on(s)); });
      }
      if (L >= 3) {
        put(1.2, function (g, s) { K.stall(g, on(s), pick(['cloth', 'pots', 'apples'], r), r); });
        put(0.5, function (g, s) { K.lanternPost(g, pole(s)); });
        put(1.5, function (g, s) { K.cart(g, on(s), 'sacks', r); });
        put(0.4, function (g, s) { K.signpost(g, pole(s), 2); });
      }
    },
    homes: function (put, L, n, r, on, pole) {
      put(0.5, function (g, s) { K.flowerBed(g, on(s), 1.2, r); });
      put(0.6, function (g, s) { K.bench(g, on(s)); });
      if (L >= 2) {
        put(0.5, function (g, s) { K.lanternPost(g, pole(s)); });
        put(0.5, function (g, s) { K.flowerBed(g, on(s), 1.4, r); });
        put(0.8, function (g, s) { K.fruitTree(g, on(s), 0.9, r); });
      }
      if (L >= 3) {
        put(1.0, function (g, s) { K.herbGarden(g, on(s), 1.6, 1.1, r); });
        put(1.3, function (g, s) { var f = on(s); K.tree(g, f, 1.0, r); K.ringBench(g, f, 0.9); });
        put(0.5, function (g, s) { K.lanternPost(g, pole(s)); });
      }
    },
    barracks: function (put, L, n, r, on, pole, edges, kc) {
      put(0.6, function (g, s) { K.dummy(g, pole(s)); });
      put(0.6, function (g, s) { K.dummy(g, pole(s)); });
      if (L >= 2) {
        put(0.8, function (g, s) { K.target(g, pole(s)); });
        put(0.8, function (g, s) { K.rack(g, on(s), 'spears', r, kc); });
      }
      if (L >= 3) {
        put(0.4, function (g, s) { K.banner(g, pole(s), 3.0, kc, r); });
        put(0.4, function (g, s) { K.banner(g, pole(s), 3.0, kc, r); });
        put(0.8, function (g, s) { K.target(g, pole(s)); });
      }
    }
  };
  /* ---------------------------------------------------------------------
   * THE TOWN GROWS UP (v8.22) - each era the realm reaches shows at its keep:
   *   Village   the crown's banners stand at the keep's gate
   *   Township  a town square opens before the keep: trodden ground (no
   *             paving - stone-heavy streets were retired at the player's
   *             wish), a stone market cross, benches and lanterns
   *   Kingdom   the keep raises two round corner towers, conical roofs and
   *             flags, and the square flies the crown's banners
   * Read from the engine's own era (sim.eraOf), for both crowns.
   * ------------------------------------------------------------------- */
  K.marketCross = function (g, f) {
    g.box(f, 0, -0.3, 0, 1.7, 0.52, 1.7, C.stoneDark, C.stoneTop);
    g.box(f, 0, 0.22, 0, 1.2, 0.2, 1.2, C.stone, C.stoneTop);
    g.box(f, 0, 0.42, 0, 0.74, 0.18, 0.74, C.stone, C.stoneTop);
    g.box(f, 0, 0.6, 0, 0.26, 2.0, 0.26, C.stone, C.stoneTop);
    g.box(f, 0, 2.2, 0, 0.86, 0.18, 0.18, C.stone, C.stoneTop);
    g.box(f, 0, 2.6, 0, 0.2, 0.32, 0.2, C.stone, C.stoneTop);
  };
  K.keepTower = function (g, x, z, h, rad, col, r, roofCol) {
    var stone = lin(0x9A9893), stoneTop = lin(0xB2B0AA), stoneDark = lin(0x7E7C77), roof = roofCol || C.tile;
    /* a round tower: footings into the ground, a stone drum, a corbelled crenellated top, a tiled cone and a flag */
    var mx = -1e9, mn = 1e9;
    for (var i = 0; i < 10; i++) { var a = i / 10 * Math.PI * 2, gh = hAt(x + Math.cos(a) * rad, z + Math.sin(a) * rad); if (gh > mx) mx = gh; if (gh < mn) mn = gh; }
    var f = F(x, mx, z, r() * 6.28), foot = mx - mn + 0.4;
    g.cyl(f, 0, -foot, 0, rad * 1.06, rad * 1.04, foot, 12, stoneDark, stoneDark, true);
    g.cyl(f, 0, 0, 0, rad, rad * 0.95, h, 12, stone, stoneTop, true);
    for (var s = 0; s < 3; s++) { var sa = s / 3 * Math.PI * 2 + 0.4; g.box(F(x + Math.cos(sa) * rad * 0.97, mx, z + Math.sin(sa) * rad * 0.97, Math.PI / 2 - sa), 0, h * 0.55, 0, 0.1, 0.5, 0.06, lin(0x2A2420)); }
    g.cyl(f, 0, h, 0, rad * 1.14, rad * 1.14, 0.32, 12, stoneDark, stoneTop);
    for (var k = 0; k < 8; k++) { var ka = k / 8 * Math.PI * 2; g.box(F(x + Math.cos(ka) * rad * 1.06, mx + h + 0.32, z + Math.sin(ka) * rad * 1.06, Math.PI / 2 - ka), 0, 0, 0, 0.34, 0.36, 0.2, stone, stoneTop); }
    g.cyl(f, 0, h + 0.32, 0, rad * 1.02, 0.04, rad * 2.0, 12, roof, shade(roof, 0.85));
    K.banner(g, F(x, mx + h + 0.32 + rad * 2.0 - 0.15, z, r() * 6.28), 1.2, col, r);
    return mx;
  };
  function eraDress(gOf, list, seed, st) {
    list.forEach(function (R) {
      if (R.type !== 'castle') return;
      var era = safe(function () { return S.sim.eraOf(R.kingdom); }, 0) || 0;
      if (era < 1) return;
      var r = rngFrom(hashStr(R.id + ':era') ^ seed), g = gOf(R.x, R.z), kc = KINGDOM_COL[R.kingdom % 2];
      function pole(s) { return F(s.x, s.post, s.z, s.yaw); }
      /* Village: the crown's banners at the gate */
      tryPlace(R, frontSpots(1.3), 0.4, function (s) { K.banner(g, pole(s), 3.2, kc, r); });
      tryPlace(R, frontSpots(1.3).reverse(), 0.4, function (s) { K.banner(g, pole(s), 3.2, kc, r); });
      st.eraBanners = (st.eraBanners || 0) + 2;
      /* Township: the square before the keep */
      if (era >= 2) safe(function () {
        var dx0 = R.hasDoor ? R.doorX : (R.x0 + R.x1) / 2, sq = null;
        [8, 10, 12, 14, 16].some(function (d) {
          return [0, -3, 3, -6, 6].some(function (o) {
            var w = toWorld(R, dx0 + o, R.z1 + d);
            if (placeOK(w[0], w[1], 2.6, null, { free: true, slope: 0.7 })) { sq = w; return true; }
            return false;
          });
        });
        if (!sq) return;
        var gs = gOf(sq[0], sq[1]);
        wornEarth(gs, sq[0], sq[1], 3.6, r);
        var cf = F(sq[0], seatPad(sq[0], sq[1], 0.85), sq[1], R.yaw);
        K.marketCross(gs, cf);
        claim(sq[0], sq[1], 1.0); solid(sq[0], sq[1], 0.85);
        /* benches facing the cross, lanterns beside them, banners in the Kingdom era */
        var ring = [[0, 2.4, Math.PI], [2.4, 0, -Math.PI / 2], [-2.4, 0, Math.PI / 2], [0, -2.4, 0]];
        ring.forEach(function (q, i) {
          var w = toWorld({ x: sq[0], z: sq[1], f: R.f }, q[0], q[1]);
          var bx = w[0], bz = w[1];
          if (!placeOK(bx, bz, 0.6, null, { free: true, slope: 0.5 })) return;
          var yaw = R.yaw + q[2];
          if (i % 2 === 0) K.bench(gs, F(bx, seatPad(bx, bz, 0.5), bz, yaw));
          else if (era >= 3) K.banner(gs, F(bx, groundMin([[bx, bz], [bx + 0.12, bz], [bx - 0.12, bz]]) - 0.05, bz, yaw), 3.0, kc, r);
          else K.lanternPost(gs, F(bx, groundMin([[bx, bz], [bx + 0.12, bz], [bx - 0.12, bz]]) - 0.05, bz, yaw));
          claim(bx, bz, 0.6); solid(bx, bz, 0.4);
        });
        st.eraSquares = (st.eraSquares || 0) + 1;
      });
      /* Kingdom: the keep's corner towers */
      if (era >= 3) safe(function () {
        [[R.x0 + 0.35, R.z0 + 0.35], [R.x1 - 0.35, R.z0 + 0.35]].forEach(function (q) {
          var w = toWorld(R, q[0], q[1]);
          K.keepTower(gOf(w[0], w[1]), w[0], w[1], Math.max(3.2, (R.H || 6) * 0.62), 1.1, kc, r, R.roofCol);
          claim(w[0], w[1], 1.4); solid(w[0], w[1], 1.2);
        });
        st.eraTowers = (st.eraTowers || 0) + 2;
      });
    });
  }

  function districtsDress(gOf, list, seed, st) {
    var DD = window.__tcDistricts;
    W.districtSpots = [];
    if (!DD || !DD.levelOf || !DD.list || !DD.list.length) return;
    /* trees hold no cells in the grid: hash every tree spot (felled ones regrow in place) */
    var th = new Map();
    (S.sim.trees || []).forEach(function (t) { var k = Math.floor(t.x / 4) + ',' + Math.floor(t.z / 4), a = th.get(k); if (!a) th.set(k, a = []); a.push(t); });
    function treeFree(x, z, rad) {
      var cx = Math.floor(x / 4), cz = Math.floor(z / 4);
      for (var i = -1; i <= 1; i++) for (var j = -1; j <= 1; j++) {
        var a = th.get((cx + i) + ',' + (cz + j)); if (!a) continue;
        for (var k = 0; k < a.length; k++) if (Math.hypot(a[k].x - x, a[k].z - z) < rad + 1.3) return false;
      }
      return true;
    }
    function on(s) { return F(s.x, s.y, s.z, s.yaw); }
    function pole(s) { return F(s.x, s.post, s.z, s.yaw); }
    DD.list.forEach(function (d) {
      var lv = DD.levelOf(d), plan = DPLAN[d.kind];
      if (!plan || !lv || lv.level < 1) return;
      var pts = DD.ptsOf(d), r = rngFrom(hashStr(d.id + ':district:' + lv.level) ^ seed);
      var sc = clamp(polyArea(pts) / 450, 0.6, 2.4), n = function (k) { return Math.max(1, Math.round(k * sc)); };
      /* candidate spots: a jittered grid over the district, in a settled order */
      var x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
      pts.forEach(function (q) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); z0 = Math.min(z0, q[1]); z1 = Math.max(z1, q[1]); });
      var cands = [];
      for (var x = x0 + 1.2; x < x1 - 1.2; x += 1.8) for (var z = z0 + 1.2; z < z1 - 1.2; z += 1.8) {
        var jx = x + (r() - 0.5) * 1.1, jz = z + (r() - 0.5) * 1.1;
        if (inPoly(pts, jx, jz)) cands.push([jx, jz]);
      }
      cands = shuffled(cands, r);
      var placed = 0;
      /* flat ground first (a prop there needs no earth mound under it), gentle slopes only after */
      function spread(x, z, rr) { var mx = -1e9, mn = 1e9; for (var i = 0; i <= 8; i++) { var a = i / 8 * Math.PI * 2, dd = i === 8 ? 0 : rr, h = hAt(x + Math.cos(a) * dd, z + Math.sin(a) * dd); if (h > mx) mx = h; if (h < mn) mn = h; } return mx - mn; }
      var used = {};
      function put(rad, fn) {
        for (var pass = 0; pass < 2; pass++) for (var ci = 0; ci < cands.length; ci++) {
          if (used[ci]) continue;
          var c = cands[ci];
          var sp = spread(c[0], c[1], Math.max(0.2, rad * 0.8));
          /* the flattest ground first; nothing on a steep bank, and the bigger the thing the gentler its ground */
          if (sp >= (pass === 0 ? 0.25 : clamp(0.6 - 0.25 * (rad - 0.5), 0.32, 0.6))) continue;
          if (!treeFree(c[0], c[1], rad)) continue;
          if (!placeOK(c[0], c[1], rad, null, { free: true, slope: 0.4 })) continue;
          used[ci] = 1;
          /* long things lie along the hillside, as anyone would stack them */
          var gx = hAt(c[0] + 0.6, c[1]) - hAt(c[0] - 0.6, c[1]), gz = hAt(c[0], c[1] + 0.6) - hAt(c[0], c[1] - 0.6);
          var yaw = Math.hypot(gx, gz) > 0.02 ? Math.atan2(-gx, -gz) + (r() < 0.5 ? 0 : Math.PI) + (r() - 0.5) * 0.3 : r() * Math.PI * 2;
          var s = { x: c[0], z: c[1], yaw: yaw };
          (function (s, sr) { var y; Object.defineProperty(s, 'y', { get: function () { if (y === undefined) y = seatPad(s.x, s.z, sr); return y; } }); })(s, Math.max(0.2, rad * 0.8));
          s.post = groundMin([[s.x, s.z], [s.x + 0.12, s.z], [s.x - 0.12, s.z], [s.x, s.z + 0.12], [s.x, s.z - 0.12]]) - 0.05;
          fn(gOf(s.x, s.z), s);
          claim(s.x, s.z, rad); solid(s.x, s.z, Math.max(0.12, rad * 0.7));
          W.districtSpots.push([s.x, s.z, rad, d.kind]);
          placed++;
          return true;
        }
        return false;
      }
      /* hedgerows along the district's own edge, with gaps to walk through */
      function edges(frac) {
        for (var i = 0; i < pts.length; i++) {
          var a = pts[i], b = pts[(i + 1) % pts.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (L < 4) continue;
          var mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, cxp = 0, czp = 0;
          pts.forEach(function (q) { cxp += q[0] / pts.length; czp += q[1] / pts.length; });
          var inx = (cxp - mx), inz = (czp - mz), il = Math.hypot(inx, inz) || 1; inx = inx / il * 0.7; inz = inz / il * 0.7;   /* a step inside the line */
          var steps = Math.floor(L / 0.5), run = [], k, budget = L * frac;
          var flush = function () {
            if (run.length * 0.5 >= 2.5 && budget > 0) {
              var p3 = run.map(function (q) { return [q[0], hAt(q[0], q[1]), q[1]]; });
              K.hedge(gOf(run[0][0], run[0][1]), p3, 0.95, r);
              for (var m = 0; m < run.length - 1; m++) { claimSeg(run[m], run[m + 1], 0.35); solidSeg(run[m], run[m + 1], 0.22); }
              budget -= run.length * 0.5; st.districtHedge = (st.districtHedge || 0) + run.length * 0.5;
            }
            run = [];
          };
          for (k = 0; k <= steps; k++) {
            if (k % 20 === 16) { flush(); k += 3; continue; }         /* a gap every ten paces */
            var t = k / steps, px = a[0] + (b[0] - a[0]) * t + inx, pz = a[1] + (b[1] - a[1]) * t + inz;
            if (treeFree(px, pz, 0.3) && placeOK(px, pz, 0.3, null, { free: true, slope: 0.9 })) run.push([px, pz]); else flush();
          }
          flush();
        }
      }
      safe(function () { plan(put, lv.level, n, r, on, pole, edges, KINGDOM_COL[0]); });
      st.districts = (st.districts || 0) + 1; st.districtProps = (st.districtProps || 0) + placed;
    });
  }

  function build() {
    var E = S.engine, sim = S.sim, br = S.br;
    if (!recoverThree()) return;
    if (!S.group || S.group.parent !== E.scene) {
      S.group = new S.T.Group(); S.group.name = 'tc_village'; E.scene.add(S.group);
    }
    clear();
    if (!ON.on) return;
    var t0 = performance.now();
    W.grid = sim.grid;
    W.seaY = safe(function () { return E.ocean.mesh.position.y; }, -1e9);
    if (!isFinite(W.seaY)) W.seaY = -1e9;
    W.slots = new Map();
    W.lights = [];
    W.solids = []; W.flowerSpots = []; W.hiveSpots = []; W.wornSpots = []; W.benches = []; W.perches = [];
    W.gOf = null;
    LIFE.spawn = []; LIFE.ok = !!lifeFindIM();
    var list = [];
    sim.buildings.forEach(function (b) {
      if (b.state !== 'complete') return;
      var en = br.entries.get(b.id);
      if (!en) return;
      var R = safe(function () { return readBuilding(b, en); });
      if (R) list.push(R);
    });
    buildNogo(list);
    buildOwners(list);
    /* a house that went up a tier since the last look gets a garland for a while */
    W.tierPrev = W.tierPrev || {}; W.celebrate = W.celebrate || {};
    var nowMs = performance.now(); W.celebUntil = 0;
    list.forEach(function (R) {
      if (!HOMEY[R.type]) return;
      var tr = (R.b && R.b.tier) || 0, pv = W.tierPrev[R.id];
      if (pv !== undefined && tr > pv) W.celebrate[R.id] = nowMs + 150000;
      W.tierPrev[R.id] = tr;
      if (W.celebrate[R.id] > nowMs) W.celebUntil = W.celebUntil ? Math.min(W.celebUntil, W.celebrate[R.id]) : W.celebrate[R.id];
    });
    var st = { bridges: 0, walls: 0, hedges: 0, laundry: 0, lanterns: 0, bunting: 0, nooks: 0, homeDetails: 0, workDetails: 0, buildings: list.length, ms: 0, tris: 0 };
    var chunks = new Map();
    function gOf(x, z) {
      var k = Math.floor((x + W.half) / CHUNK) + ',' + Math.floor((z + W.half) / CHUNK), g = chunks.get(k);
      if (!g) { g = new G(); chunks.set(k, g); }
      return g;
    }
    W.gOf = gOf; CRAFT.on = true; CRAFT.h = new Map();
    var seed = hashStr(sim.world && sim.world.seed);
    var civic = list.filter(function (R) { return CIVIC[R.type]; });
    /* the links first, so the homes fill in around them */
    if (ON.links) {
      var linkCount = new Map(), pairs = [];
      for (var i = 0; i < list.length; i++) {
        var A = list[i]; if (!LINKABLE[A.type]) continue;
        for (var j = i + 1; j < list.length; j++) {
          var B = list[j]; if (!LINKABLE[B.type] || A.kingdom !== B.kingdom) continue;
          var dist = Math.hypot(A.x - B.x, A.z - B.z);
          if (dist < 18) pairs.push([dist, A, B]);
        }
      }
      pairs.sort(function (a, b) { return a[0] - b[0]; });
      pairs.forEach(function (pr) {
        var A = pr[1], B = pr[2];
        if ((linkCount.get(A.id) || 0) >= 2 || (linkCount.get(B.id) || 0) >= 2) return;
        var r = rngFrom(hashStr(A.id + '|' + B.id) ^ seed);
        var civicNear = civic.some(function (Cv) { return Math.hypot(Cv.x - (A.x + B.x) / 2, Cv.z - (A.z + B.z) / 2) < 26; });
        var ok = safe(function () { return linkPair(gOf((A.x + B.x) / 2, (A.z + B.z) / 2), A, B, civicNear, r, st) || linkPair(gOf((A.x + B.x) / 2, (A.z + B.z) / 2), B, A, civicNear, r, st); }, false);
        if (ok) { linkCount.set(A.id, (linkCount.get(A.id) || 0) + 1); linkCount.set(B.id, (linkCount.get(B.id) || 0) + 1); }
      });
      var homes = list.filter(function (R) { return HOMEY[R.type]; });
      safe(function () {
        var r = rngFrom(seed ^ 0x51ed);
        st.nooks = 0;
        var gproxy = new G();
        nooks(gproxy, homes, r, st);
        if (gproxy.p.length) chunks.set('nooks', gproxy);
      });
    }
    /* the streets after the links and before the homes */
    if (ON.links) safe(function () { roadDetail(gOf, list, seed, st); });
    if (ON.links) safe(function () { stalls(gOf, list, seed, st); });
    if (ON.links) safe(function () { streets(gOf, list, seed, st); });
    /* footings first: nothing floats */
    list.forEach(function (R) {
      if (R.type === 'stone_wall' || R.type === 'market' || R.type === 'farm') return;
      var r = rngFrom(hashStr(R.id + ':footing') ^ seed);
      st.footings = (st.footings || 0) + (safe(function () { return groundSkirt(gOf(R.x, R.z), R, r); }, 0) || 0);
      /* (no plaster band is drawn under a lifted roof any more: nothing lifts a roof now) */
    });
    list.forEach(function (R) {
      var r = rngFrom(hashStr(R.id + ':village') ^ seed), g = gOf(R.x, R.z);
      if (HOMEY[R.type]) { if (ON.homes) safe(function () { dressHome(g, R, r, st); }); }
      else if (ON.work && R.type !== 'stone_wall') safe(function () { dressWork(g, R, r, st); });
    });
    if (ON.work) safe(function () { districtsDress(gOf, list, seed, st); });
    if (ON.work) safe(function () { eraDress(gOf, list, seed, st); });
    if (ON.homes) safe(function () { meadow(gOf, list, seed, st); });
    if (ON.homes) safe(function () { groves(gOf, list, seed, st); });
    if (ON.homes) safe(function () { ground(gOf, list, seed, st); });
    safe(function () { cropsBuild(list, seed, st); });
    CRAFT.on = false;
    safe(function () { lifeSetup(list, seed); st.hens = LIFE.hens.length; st.carts = LIFE.carts.length; st.cartBlocked = W.cartBlock ? W.cartBlock.size : -1; st.cartStops = (LIFE.stops || []).length; });
    safe(function () { birdSetup(list, seed); st.birds = LIFE.birds.length; });
    safe(function () { keeperSetup(); st.keepers = LIFE.keepers.length; });
    safe(function () { petsSetup(list, seed); st.dogs = LIFE.dogs.length; st.cats = LIFE.cats.length; st.butterflies = LIFE.flies.length; st.bees = LIFE.bees.length; });
    chunks.forEach(function (g, k) { if (g.leaf && g.leaf.p.length) chunks.set(k + '|leaf', g.leaf); g.leaf = null; });
    chunks.forEach(function (g) {
      if (!g.p || !g.p.length) return;
      var m = toMesh(g);
      S.group.add(m); S.meshes.push(m);
      st.tris += g.p.length / 9;
    });
    var pools = safe(buildPools);
    if (pools) { S.group.add(pools); S.meshes.push(pools); st.lights = W.lights.length; }
    W.surfaces = bedSurfaces(list); hookSurfaces(sim);
    syncColliders(sim); st.solids = W.solids.length;
    st.ms = Math.round(performance.now() - t0);
    S.stats = st;
    S.built++;
  }

  /* ---------------------------------------------------------------------
   * FOLLOW THE TOWN
   * ------------------------------------------------------------------- */
  function townKey(sim, br) {
    var n = 0; sim.buildings.forEach(function (b) { if (b.state === 'complete') n++; });
    var dk = safe(function () { return window.__tcDistricts && window.__tcDistricts.sig ? window.__tcDistricts.sig() : ''; }, '');
    var eras = safe(function () { return sim.eraOf(0) + ',' + sim.eraOf(1); }, '');
    return [sim.buildingVersion, sim.roadVersion, n, br.entries.size, ON.on, ON.links, ON.homes, ON.work, dk, eras].join('|');
  }
  function tick() {
    var E = window.__engine, gp = E && E.gameplay, sim = gp && gp.sim, br = gp && gp.buildingRender;
    if (!E || !sim || !br || !br.sharedMat || !sim.buildings || !sim.buildings.size) return;
    if (E !== S.engine || sim !== S.sim || br !== S.br) {
      clear();
      if (S.group && S.group.parent) S.group.parent.remove(S.group);
      S.group = null; S.T = null; S.key = ''; S.pendingKey = '';
      S.engine = E; S.sim = sim; S.br = br;
    }
    if (W.celebUntil && performance.now() > W.celebUntil) { W.celebUntil = 0; S.key = ''; S.pendingKey = ''; }
    var k = townKey(sim, br);
    if (k === S.key) return;
    if (k !== S.pendingKey) { S.pendingKey = k; S.changedAt = performance.now(); return; }
    if (performance.now() - S.changedAt < QUIET_MS) return;
    S.key = k;
    safe(build);
  }
  setInterval(function () { safe(tick); }, POLL_MS);

  window.__tcVillage = {
    get version() { return VERSION; },
    get benches() { return W.benches || []; },
    get stats() { return S.stats; },
    get stallAt() { return W.stallAt || []; },
    get treesAt() { return W.treesAt || []; },
    get life() { return LIFE; },
    get cartWhy() { return W.cartWhy; },
    get world() { return W; },
    get kit() { return { K: K, G: G, F: F, P: P, C: C, lin: lin, shade: shade, rng: rngFrom, toMesh: toMesh, CRAFT: CRAFT, S: S }; },
    groundAt: function (x, z) { return (W.rH || hAt)(x, z); },
    get state() { return { on: ON.on, links: ON.links, homes: ON.homes, work: ON.work, built: S.built, meshes: S.meshes.length, lastError: S.lastError }; },
    set: function (o) {
      o = o || {};
      ['on', 'links', 'homes', 'work'].forEach(function (k) { if (k in o) ON[k] = !!o[k]; });
      try { localStorage.setItem(LS_KEY, JSON.stringify(ON)); } catch (e) {}
      S.key = ''; S.pendingKey = '';
      return this.state;
    },
    rebuild: function () { S.key = ''; S.pendingKey = ''; S.changedAt = 0; safe(build); return S.stats; },
  };
  log('The Living Village v' + VERSION + ' loaded');
})();