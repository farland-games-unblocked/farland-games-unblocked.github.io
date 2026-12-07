/* =========================================================================
 * TWIN CROWNS — COMMON SENSE (tc_logic.js)  v1.0.0
 * =========================================================================
 * Small rules that make the world behave the way a player expects.
 *
 *   ROCKS     No building may stand inside a boulder field (stone, iron,
 *             coal or gold deposit). Mines and quarries keep their own rule
 *             (THE SEAMS, tc_mines.js): they stand beside the rock.
 *
 * Every rule wraps the engine's own placement check: when the engine says
 * yes but the rule says no, the player sees the rule's reason in the usual
 * placement tooltip. Reachable through window.__tcLogic.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcLogic) return;
  var VERSION = '1.0.0';
  var S = { sim: null, blocked: 0, colliders: 0 };

  function safe(fn, d) { try { return fn(); } catch (e) { return d; } }
  var DIGS = /mine|quarry|stonecutter/;

  function rectHitsCircle(q, cx, cz, r) {
    var nx = Math.max(q.x0, Math.min(cx, q.x1)), nz = Math.max(q.z0, Math.min(cz, q.z1));
    return (nx - cx) * (nx - cx) + (nz - cz) * (nz - cz) < r * r;
  }
  function rockUnder(footprint) {
    var deps = safe(function () { return window.__engine.world.deposits; }, null);
    if (!deps || !footprint) return null;
    for (var i = 0; i < deps.length; i++) {
      var d = deps[i];
      if (!d || !d.position || d.amount <= 0) continue;
      var r = (d.radius || 3) * 0.82;
      for (var k = 0; k < footprint.length; k++) {
        var q = footprint[k];
        if (q.kind !== 'ground' && q.kind !== 'air' && q.kind !== 'yard') continue;
        if (rectHitsCircle(q, d.position.x, d.position.z, r)) return d;
      }
    }
    return null;
  }

  /* ---- THE ORNAMENTS (tc_decor) had no outline and no colliders: they could be placed on
   * top of houses and villagers walked through them. Each now has a real footprint (local
   * half-extents in metres, measured from its model) and a collider. ---- */
  var DECOR = {
    tc_fountain: { hx: 1.7, hz: 1.7, col: [[-1.6, -1.6, 1.6, 1.6]] },
    tc_statue: { hx: 1.15, hz: 1.15, col: [[-1.0, -1.0, 1.0, 1.0]] },
    tc_flowerbed: { hx: 1.6, hz: 1.6, col: [[-1.45, -1.45, 1.45, 1.45]] },
    tc_lantern: { hx: 0.45, hz: 0.45, col: [[-0.28, -0.28, 0.28, 0.28]] },
    tc_garden: { hx: 3.5, hz: 3.4, col: [[-3.4, -3.3, 3.4, 3.0]] },
  };
  function decorRect(type, x, z, rot) {
    var d = DECOR[type]; if (!d) return null;
    var r8 = ((rot || 0) % 8 + 8) % 8, hx, hz;
    if (r8 % 2 === 1) { hx = hz = Math.max(d.hx, d.hz) * 1.2; }       /* a diagonal turn: the safe square */
    else if (r8 % 4 === 2) { hx = d.hz; hz = d.hx; }                    /* a quarter turn: width and depth swap */
    else { hx = d.hx; hz = d.hz; }
    return { x0: x - hx, z0: z - hz, x1: x + hx, z1: z + hz, kind: 'ground' };
  }
  function overlaps(a, b) { return a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1; }
  function decorVerdict(sim, type, x, z, rot, v) {
    var R = decorRect(type, x, z, rot), hit = null;
    sim.buildings.forEach(function (b) {
      if (hit || !b || b.state === 'removed') return;
      if (Math.abs(b.x - x) > 14 || Math.abs(b.z - z) > 14) return;
      var rects = safe(function () { return sim.buildingPlacementRects(b); }, []) || [];
      for (var i = 0; i < rects.length; i++) if (overlaps(R, rects[i])) { hit = b; return; }
    });
    if (hit) return { ok: false, reason: 'Overlaps the ' + String(hit.type).replace(/^tc_/, '').replace(/_/g, ' '), footprint: [R] };
    var g = sim.grid;
    for (var px = R.x0 + 0.3; px < R.x1; px += 1) for (var pz = R.z0 + 0.3; pz < R.z1; pz += 1) {
      var cx = Math.floor((px + 280) / 4), cz = Math.floor((pz + 280) / 4), idx = cz * 140 + cx;
      if (g && g.road && g.road[idx]) return { ok: false, reason: 'Not on the road — beside it', footprint: [R] };
    }
    var out = {}; for (var k in v) out[k] = v[k];
    out.footprint = [R];
    return out;
  }

  function wrap(sim) {
    if (!sim || typeof sim.canPlaceAt !== 'function' || sim.canPlaceAt.__tcLogic) return;
    var orig = sim.canPlaceAt;
    sim.canPlaceAt = function (type, kingdomId, x, z, rot) {
      var v = orig.apply(this, arguments);
      if (v && v.ok && DECOR[type]) { var self = this; v = safe(function () { return decorVerdict(self, type, x, z, rot, v); }, v); }
      if (!v || !v.ok || DIGS.test(String(type))) return v;
      var rock = safe(function () { return rockUnder(v.footprint); }, null);
      if (rock) {
        S.blocked++;
        return { ok: false, reason: 'Rocks in the way — build clear of the ' + (rock.type === 'stone' ? 'boulders' : rock.type + ' seam'), footprint: v.footprint, doorstep: v.doorstep };
      }
      return v;
    };
    sim.canPlaceAt.__tcLogic = true;
  }
  function wrapDecor(sim) {
    if (typeof sim.buildingPlacementRects === 'function' && !sim.buildingPlacementRects.__tcLogic) {
      var ob = sim.buildingPlacementRects;
      sim.buildingPlacementRects = function (b) {
        if (b && DECOR[b.type]) return [decorRect(b.type, b.x, b.z, b.rot)];
        return ob.apply(this, arguments);
      };
      sim.buildingPlacementRects.__tcLogic = true;
      safe(function () { sim.footprintRects && sim.buildings.forEach(function (b) { if (DECOR[b.type]) sim.footprintRects.delete(b.id); }); });
    }
    if (typeof sim.localColliders === 'function' && !sim.localColliders.__tcLogic) {
      var ol = sim.localColliders;
      sim.localColliders = function (b) {
        var r = ol.apply(this, arguments);
        if ((!r || !r.length) && b && DECOR[b.type]) return DECOR[b.type].col.map(function (q) { return q.slice(); });
        return r;
      };
      sim.localColliders.__tcLogic = true;
      /* ornaments already standing get their colliders now */
      safe(function () {
        sim.buildings.forEach(function (b) {
          if (!DECOR[b.type]) return;
          if (sim.colliders.some(function (c) { return c && c.buildingId === b.id; })) return;
          sim.registerColliders(b);
          S.colliders++;
        });
      });
    }
  }

  setInterval(function () {
    var sim = safe(function () { return window.__engine.gameplay.sim; }, null);
    if (!sim) return;
    if (sim !== S.sim) { S.sim = sim; }
    /* tc_mines may wrap after us on a fresh world: re-check every tick */
    wrap(sim);
    safe(function () { wrapDecor(sim); });
  }, 500);

  window.__tcLogic = {
    get version() { return VERSION; },
    get stats() { return { blocked: S.blocked, colliders: S.colliders }; },
    rockUnder: rockUnder,
  };
})();
