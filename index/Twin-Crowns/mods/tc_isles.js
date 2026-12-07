/* =========================================================================
 * TWIN CROWNS - THE TACTICAL ISLES (tc_isles.js)                     v1.0 beta
 * =========================================================================
 * A third world for the New Kingdom screen, beside "Single Island" and "1v1
 * Duel": two larger islands shaped for war. The classic worlds are untouched
 * - this one is only built when "Tactical Isles" is chosen (layout
 * "tactical"), and a save made on it reloads on it.
 *
 * Every island (the rival's is its mirror, so the duel stays fair):
 *   THE HOME PLAIN   the larger rear of the island, gently rolling, where the
 *                    keep is founded - room to build a town.
 *   THE SPINE        a rocky ridge across the island's front, between home and
 *                    the sea the enemy comes from, broken by TWO PASSES - the
 *                    chokepoints an army must take.
 *   THE RIVER        runs from the spine across the front plain to the sea;
 *                    deep water but for TWO FORDS - lines to hold.
 *   THE LANDING BAY  one wide, gentle sandy cove on the front coast; the rest of
 *                    that coast rises in CLIFFS - a fleet has one good beach.
 *   THE KNOLLS       two hills on the home plain - high ground for towers.
 *   THE ISLET        a small isle in the strait, the island's forward outpost.
 *
 * The terrain is drawn by the engine exactly as before (same noise family,
 * same coast warp, same terraced bumps, same colours and textures): only the
 * shape of the land is new.
 * ========================================================================= */
(function () {
  'use strict';
  var I = window.__tcIsles = window.__tcIsles || {};
  I.version = '1.0.0';
  I.R = 112;                                         /* the island's radius (the classic duel's is 92) */
  I.centers = [{ x: -152, z: -10 }, { x: 152, z: 12 }];

  function sstep(a, b, x) { var t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  function segDist(px, pz, ax, az, bx, bz) {
    var dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz, t = L ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / L)) : 0;
    var qx = ax + dx * t, qz = az + dz * t; return [Math.hypot(px - qx, pz - qz), t];
  }

  /* one island: lib carries the engine's own noise and random classes */
  function Isle(seed, idx, center, dir, plan, lib) {
    var rng = new lib.Rand(lib.hash(seed, 'tactical-isle-' + idx)), simplex = new lib.Simplex(rng);
    this.cx = center.x + rng.float(-6, 6); this.cz = center.z + rng.float(-6, 6); this.dir = dir; this.plan = plan;
    this.warp = new lib.Fbm(simplex, 3, 2, 0.5); this.coast = new lib.Fbm(simplex, 4, 2.15, 0.55); this.hills = new lib.Fbm(simplex, 5, 2, 0.5);
    this.region = new lib.Fbm(simplex, 3, 2, 0.5); this.ridged = new lib.Ridged(simplex, 4, 2.1, 0.5); this.detail = new lib.Fbm(simplex, 3, 2.3, 0.5);
    this.ox = rng.float(0, 512); this.oz = rng.float(0, 512);
    var R = I.R; this.R = R;
    /* the river's course, in the island's own frame (u toward the enemy, v along the coast) */
    var p = plan;
    /* the river's course: four guide points, smoothed into a curve and given a gentle meander */
    var ctl = [[p.ridgeU + 6, p.riverV], [p.ridgeU + 0.32 * R, p.riverV + p.riverBend], [0.62 * R, (p.riverV + p.bayV) / 2], [0.98 * R, p.bayV + 4]], pts = [];
    function cr(a, b, c, d, t) { var t2 = t * t, t3 = t2 * t; return 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3); }
    for (var s = 0; s < ctl.length - 1; s++) for (var k = 0; k < 12; k++) {
      var t0 = k / 12, a0 = ctl[Math.max(0, s - 1)], b0 = ctl[s], c0 = ctl[s + 1], d0 = ctl[Math.min(ctl.length - 1, s + 2)];
      pts.push([cr(a0[0], b0[0], c0[0], d0[0], t0), cr(a0[1], b0[1], c0[1], d0[1], t0)]);
    }
    pts.push(ctl[ctl.length - 1]);
    for (var q = 1; q < pts.length - 1; q++) {
      var dx = pts[q + 1][0] - pts[q - 1][0], dz = pts[q + 1][1] - pts[q - 1][1], L = Math.hypot(dx, dz) || 1, w = 6 * Math.sin(q / pts.length * Math.PI * 5 + p.phase) * Math.sin(q / pts.length * Math.PI);
      pts[q] = [pts[q][0] - dz / L * w, pts[q][1] + dx / L * w];
    }
    this.river = pts;
    /* lengths and a bounding box, worked out once: the height is asked for hundreds of thousands of points */
    this.rlen = []; this.rtotal = 0; var bx0 = 1e9, bx1 = -1e9, bz0 = 1e9, bz1 = -1e9;
    for (var j = 0; j < pts.length - 1; j++) { var sl = Math.hypot(pts[j + 1][0] - pts[j][0], pts[j + 1][1] - pts[j][1]); this.rlen.push(sl); this.rtotal += sl; }
    pts.forEach(function (q) { bx0 = Math.min(bx0, q[0]); bx1 = Math.max(bx1, q[0]); bz0 = Math.min(bz0, q[1]); bz1 = Math.max(bz1, q[1]); });
    this.rbox = [bx0 - 15, bx1 + 15, bz0 - 15, bz1 + 15];
    this.fords = [0.38, 0.72];
    this.islet = { u: R * 1.28, v: p.isletV, r: 11 };
  }
  Isle.prototype.local = function (x, z) {
    var u = (x - this.cx) * this.dir, v = (z - this.cz) * this.dir;
    return [u, v];
  };
  Isle.prototype.mask = function (x, z) {
    var R = this.R, p = this.plan;
    var wx = 16 * this.warp.sample(0.008 * x + this.ox, 0.008 * z + this.oz), wz = 16 * this.warp.sample(0.008 * x + this.oz + 77.7, 0.008 * z + this.oz + 33.3);
    var L = this.local(x + wx, z + wz), u = L[0], v = L[1];
    /* a broad isle, longer along the coast than toward the enemy */
    var n = Math.hypot(u / 1.0, v / 1.12);
    n += 11 * this.coast.sample(0.021 * x + this.ox, 0.021 * z + this.oz);
    n /= 1 + 0.12 * Math.abs(Math.sin(2 * Math.atan2(v, u) + this.ox));
    /* the landing bay bites into the front coast */
    n += 20 * Math.exp(-(Math.pow(u - 0.86 * R, 2) + Math.pow(v - p.bayV, 2)) / (26 * 26));
    /* the world's edge: the land curves away before the border, so the sea floor there is always
     * deep (the water past the map's edge repeats the edge's own floor - shallow ground there would
     * show as endless pale streaks across the sea) */
    var ex = Math.abs(x) - 226, ez = Math.abs(z) - 226;
    if (ex > 0) n += ex * ex * 0.12;
    if (ez > 0) n += ez * ez * 0.12;
    var main = 1 - sstep(0.78 * R, 1.06 * R, n);
    /* the islet in the strait */
    var Li = this.local(x, z), di = Math.hypot(Li[0] - this.islet.u, Li[1] - this.islet.v) + 3 * this.coast.sample(0.05 * x, 0.05 * z);
    var islet = 1 - sstep(this.islet.r * 0.7, this.islet.r * 1.08, di);
    return Math.max(main, islet);
  };
  /* how far a point (island frame) is from the river's course: a cheap look first */
  Isle.prototype.riverDist = function (u, v) {
    var bb = this.rbox, rv = this.river, best = 1e9;
    if (!(u > bb[0] - 20 && u < bb[1] + 20 && v > bb[2] - 20 && v < bb[3] + 20)) return 1e9;
    for (var i = 0; i < rv.length - 1; i += 2) { var j = Math.min(i + 2, rv.length - 1), sd = segDist(u, v, rv[i][0], rv[i][1], rv[j][0], rv[j][1]); if (sd[0] < best) best = sd[0]; }
    return best;
  };
  Isle.prototype.landHeight = function (x, z) {
    var R = this.R, p = this.plan, L = this.local(x, z), u = L[0], v = L[1];
    var hills = this.hills.sample01(0.012 * x + this.ox, 0.012 * z + this.oz);
    var detail = this.detail.sample(0.05 * x + this.oz, 0.05 * z + this.ox);
    /* the islet: low and sandy-green */
    if (Math.hypot(u - this.islet.u, v - this.islet.v) < this.islet.r * 1.6 && u > R * 0.98) return 2.4 + 2.2 * hills + 0.8 * detail;
    /* the home plain: gently rolling */
    var h = 3.4 + 4.6 * hills + 1.4 * detail;
    /* a mountain shoulder at one rear flank, where the stone and ore are */
    var region = sstep(0.5, 0.78, this.region.sample01(0.0045 * x + this.oz, 0.0045 * z + this.ox));
    var flank = Math.exp(-(Math.pow(u + 0.2 * R, 2) + Math.pow(v - p.mountV, 2)) / (28 * 28));            /* close enough to the keep to quarry */
    h += (0.35 * region + flank) * this.ridged.sample(0.028 * x + this.ox, 0.028 * z + this.oz) * 17;
    /* the knolls */
    p.knolls.forEach(function (k) { h += k.h * Math.exp(-(Math.pow(u - k.u, 2) + Math.pow(v - k.v, 2)) / (k.r * k.r)); });
    /* the spine across the front, broken by two passes */
    var ru = p.ridgeU + 9 * Math.sin(v * 0.028 + p.phase), across = (u - ru) / p.ridgeW;
    var along = 1 - sstep(0.62 * R, 0.86 * R, Math.abs(v));
    var pass = Math.max(Math.exp(-Math.pow((v - p.passV[0]) / 8, 2)), Math.exp(-Math.pow((v - p.passV[1]) / 8, 2)));
    var spine = p.ridgeH * Math.exp(-across * across) * along * (1 - 0.82 * pass);
    h += spine * (0.85 + 0.3 * this.ridged.sample(0.03 * x + this.oz, 0.03 * z + this.ox));
    /* cliffs: the front coast stands high, except at the bay */
    var front = sstep(0.45 * R, 0.8 * R, u), bay = Math.exp(-(Math.pow(u - 0.86 * R, 2) + Math.pow(v - p.bayV, 2)) / (30 * 30));
    h += front * (1 - bay) * 5.5 * sstep(12, 28, this.riverDist(u, v));         /* no cliff walls beside the river */
    h -= bay * front * 2.2;                                               /* the bay slopes gently to the sand */
    /* the engine's own terraced bumps, so the ground looks as it always has */
    var o = sstep(4.5, 6.5, h) * (1 - sstep(9, 12, h));
    h += 1.1 * o * Math.sin(0.9 * h);
    /* the river: deep water in its bed, banks easing down, two fords to cross by */
    var best = 1e9, bt = 0, acc = 0, total = this.rtotal, rv = this.river, i, bb = this.rbox;
    if (u > bb[0] && u < bb[1] && v > bb[2] && v < bb[3]) for (i = 0; i < rv.length - 1; i++) {
      var sd = segDist(u, v, rv[i][0], rv[i][1], rv[i + 1][0], rv[i + 1][1]), segL = this.rlen[i];
      if (sd[0] < best) { best = sd[0]; bt = (acc + sd[1] * segL) / total; }
      acc += segL;
    }
    best += 1.2 * this.detail.sample(0.08 * x, 0.08 * z);
    if (best < 13) {
      /* in the bed the water stands over the earth; the banks ease up to the plain */
      var bank = sstep(3, 12, best), floor = best < 3 ? -2.6 + best * 0.5 : 0.7;
      h = h * bank + floor * (1 - bank);
      for (var f = 0; f < this.fords.length; f++) if (Math.abs(bt - this.fords[f]) * total < 4.5) h = Math.max(h, 0.6 + 0.1 * detail);
    }
    return h;
  };

  /* the plan both islands share (mirrored), so neither crown gets the better ground */
  function planFor(seed, lib) {
    var r = new lib.Rand(lib.hash(seed, 'tactical-plan')), R = I.R, side = r.chance(0.5) ? 1 : -1;
    return {
      ridgeU: R * (0.28 + r.float(0, 0.08)), ridgeW: 11 + r.float(0, 3), ridgeH: 14 + r.float(0, 4), phase: r.float(0, 6.28),
      passV: [-R * (0.22 + r.float(0, 0.12)), R * (0.18 + r.float(0, 0.14))],
      bayV: side * R * (0.2 + r.float(0, 0.18)), riverV: -side * R * (0.38 + r.float(0, 0.12)), riverBend: side * r.float(6, 16),
      mountV: -side * R * (0.32 + r.float(0, 0.08)),
      /* a steep rocky knoll a stone's throw from home (stone shows on its flanks), and a gentle hill for a tower */
      knolls: [{ u: 0.02 * R, v: side * 0.34 * R, r: 8 + r.float(0, 2), h: 7 + r.float(0, 2) }, { u: -0.42 * R, v: -side * 0.08 * R, r: 10 + r.float(0, 3), h: 4 + r.float(0, 1.5) }],
      isletV: side * R * (0.5 + r.float(0, 0.2))
    };
  }

  /* where the engine should rather put forests and stone: on the home side of the spine, within a
   * working walk of the keep (the front plain keeps some woods, but a crown must not starve for
   * timber behind its own ridge). x, z in the world; kind 'forest' | 'stone' | 'iron' | 'coal' | 'gold' */
  I.bias = function (x, z, kind) {
    var isle = null; (I.isles || []).forEach(function (s) { if (!isle || Math.hypot(x - s.cx, z - s.cz) < Math.hypot(x - isle.cx, z - isle.cz)) isle = s; });
    if (!isle) return 0;
    var L = isle.local(x, z), u = L[0], d = Math.hypot(L[0], L[1]), R = isle.R, p = isle.plan;
    var home = u < p.ridgeU - 6 ? 1 : 0, reach = d < (kind === 'forest' ? 86 : 92) ? 1 : 0;
    /* the keep stands near the middle: a woodcutter there must have timber within its claim */
    if (kind === 'forest') return home * (d < 62 ? 0.85 : d < 86 ? 0.3 : 0) - (u > p.ridgeU + 4 ? 0.3 : 0);
    if (kind === 'stone') return home * reach * 0.35;
    return 0;
  };
  /* THE HOME GROVE: a small wood on the home side of every island, a short walk from where the keep
   * will stand - so a woodcutter can always be founded inside the keep's claim on the first day */
  I.homeGrove = function (idx, world) {
    var isle = I.isles && I.isles[idx]; if (!isle) return null;
    var R = isle.R, tries = [[-0.25, 0.3], [-0.25, -0.3], [-0.38, 0.12], [-0.38, -0.12], [0.02, 0.36], [0.02, -0.36]];
    for (var i = 0; i < tries.length; i++) {
      var u = tries[i][0] * R, v = tries[i][1] * R, x = isle.cx + u * isle.dir, z = isle.cz + v * isle.dir;
      var y = world.heightAt(x, z), s = world.slopeAt(x, z);
      if (y >= 2.4 && y <= 12 && s <= 0.45 && world.islandAt(x, z) === idx) return { x: x, z: z, y: y, score: 9, tcRadius: 16, tcHome: true };
    }
    return null;
  };
  /* called by the engine's world builder when the layout is "tactical" */
  I.islands = function (seed, centers, swap, lib) {
    var plan = planFor(seed, lib);
    /* each island faces the strait (the middle of the map), whichever side it lies on */
    var a = new Isle(seed, swap ? 1 : 0, centers[0], centers[0].x < 0 ? 1 : -1, plan, lib), b = new Isle(seed, swap ? 0 : 1, centers[1], centers[1].x < 0 ? 1 : -1, plan, lib);
    I.isles = [a, b];
    return [a, b];
  };
})();
