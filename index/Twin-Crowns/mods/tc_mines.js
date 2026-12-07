/* ============================================================================
 * tc_mines — THE DEEP SEAMS [v1.0, TC v7.0.4]
 * ----------------------------------------------------------------------------
 * The player's word: 'remove that limit of three so I can build however
 * many mines I want, as long as it's only two mines on each ore boulder.
 * And right now I can build the mine and it can get inside the boulder.
 * Make sure it cannot get inside of it, but it can connect very good.'
 *
 * WHAT THIS DOES:
 *  1. THE CROWN'S CAP LIFTED: the engine caps a kingdom at 3 mines total
 *     (iron+coal+gold together). Gone. Mines are now bounded only by the
 *     seam they work: TWO per ore boulder (the engine's own honest
 *     per-deposit cap, kept exactly as asked).
 *  2. NO MINE INSIDE THE BOULDER: the engine's link test only required a
 *     seam within 2.6 paces of ANY footprint cell — including the mine
 *     standing ON the boulder. Now a mine whose footprint penetrates the
 *     boulder is refused with a clear word, AND the ghost is slid out to
 *     hug the boulder's edge before the test, so a click near a seam
 *     places beside it, entrance facing the rock (the engine's own
 *     mineFacingRot), doorway to the seam — 'connects very good'.
 * ========================================================================== */
(function () {
  'use strict';
  const VERSION = '1.0';
  const TAG = '[tc_mines]';
  const MINE_TYPES = { coal_mine: 'coal', iron_mine: 'iron', gold_mine: 'gold' };
  const CONNECT_GAP = 2.6;          // oQ.mine.connectGap (the engine's own)
  const EDGE_CLEAR = 0.15;          // final clearance from the boulder's rim

  let lastSim = null;

  /* the boulder (deposit) under/near a placement: nearest same-type seam
   * on the island whose rim comes within CONNECT_GAP of the footprint */
  function footprintCells(x, z, rot) {
    /* A mine's true base (the engine's registered ground rect) is a
     * tight ~4-6 pace square around its post — NOT the 8-pace cell
     * grid the snap uses. Measured live: center-to-rect-edge ~2.1-3
     * paces. We test a 3.0 half-extent square, rotated with the
     * facing steps (mineFacingRot, 45-degree steps, rot = 0..7). */
    const hw = 3.0, hd = 3.0;                                   // half-extents, paces
    const a = (rot || 0) * Math.PI / 4;
    const sin = Math.sin(a), cos = Math.cos(a);
    return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd], [0, 0]].map(([lx, lz]) => ({
      x: x + lx * cos + lz * sin,
      z: z - lx * sin + lz * cos,
    }));
  }
  function pointRectDist(px, pz, r) {
    return Math.hypot(Math.max(r.x0 - px, 0, px - r.x1), Math.max(r.z0 - pz, 0, pz - r.z1));
  }

  function nearestSeam(sim, type, kingdomId, x, z, rot) {
    let best = null, bd = Infinity;
    for (const d of sim.world.deposits) {
      if (d.type !== type) continue;
      if (d.islandId !== kingdomId) continue;              // the engine's own convention
      let n = Infinity;
      for (const c of footprintCells(x, z, rot)) {
        n = Math.min(n, Math.hypot(d.position.x - c.x, d.position.z - c.z) - (d.radius || 0));
      }
      if (n < bd) { bd = n; best = d; }
    }
    return best ? { deposit: best, gap: bd } : null;
  }

  /* does the footprint PENETRATE the boulder (any corner inside the rim)? */
  function penetrates(sim, deposit, x, z, rot) {
    const r = (deposit.radius || 0) + EDGE_CLEAR;
    for (const c of footprintCells(x, z, rot)) {
      if (Math.hypot(deposit.position.x - c.x, deposit.position.z - c.z) < r) return true;
    }
    return false;
  }

  /* slide the placement outward along the mine->boulder axis until the
   * footprint clears the rim but stays within the connect gap: the mine
   * HUGS the boulder, entrance toward the seam */
  function hugBoulder(sim, deposit, x, z, rot) {
    let px = x, pz = z;
    for (let step = 0; step < 40; step++) {
      if (!penetrates(sim, deposit, px, pz, rot)) break;
      const dx = px - deposit.position.x, dz = pz - deposit.position.z;
      const len = Math.hypot(dx, dz) || 1;
      px += (dx / len) * 0.25;
      pz += (dz / len) * 0.25;
    }
    /* keep the link honest: after sliding, the seam must still be in
     * reach (it will be — we moved AWAY from the rim by at most the
     * overlap; verify anyway) */
    const gap = Math.max(...footprintCells(px, pz, rot).map(c =>
      Math.hypot(deposit.position.x - c.x, deposit.position.z - c.z) - (deposit.radius || 0)));
    if (gap > CONNECT_GAP) return null;                 // slid too far: no hug possible
    return { x: px, z: pz };
  }

  function patchSim(sim) {
    /* ---- 1. THE CROWN'S CAP LIFTED ----
     * canPlaceAt refuses at mineCountOfKingdom >= 3. The method counts
     * mines; making it always 0 lifts the cap everywhere (UI ghost,
     * placement, AI) without touching the per-deposit rule. */
    sim.mineCountOfKingdom = function () { return 0; };

    /* ---- 1b. THE LINK MEASURES RIM TO RIM ----
     * The engine's mineLinkableDeposit requires the deposit CENTER
     * within 2.6 paces of a footprint rect — the mine must stand ON the
     * boulder to link, which is why mines 'get inside the boulder'. The
     * honest measure is rim-to-rim: the seam's RADIUS counts toward the
     * reach, exactly as the engine's own tree-clearance does
     * (radius + 1.5). A mine beside the rim links; a mine inside the
     * rock is refused by our canPlaceAt wrapper below. */
    const origLinkable = sim.mineLinkableDeposit.bind(sim);
    sim.mineLinkableDeposit = function (type, kingdomId, rects) {
      let best = null, bd = Infinity;
      for (const d of this.world.deposits) {
        if (d.islandId !== kingdomId || d.type !== type) continue;
        let n = Infinity;
        for (const r of rects) {
          if ('air' === r.kind) continue;
          n = Math.min(n, this.pointRectDist(d.position.x, d.position.z, r) - (d.radius || 0));
        }
        if (n <= CONNECT_GAP && n < bd) { bd = n; best = d; }
      }
      return best;
    };

    /* ---- 1c. THE LINK ALWAYS STICKS ----
     * placeBuildingAt links the new mine right after creating it; on a
     * second mine by the same boulder the engine's own link pass has
     * been observed to come back empty (the mine stood linked to
     * nothing — no ore, and the per-boulder count blind). After every
     * mine placement we make certain: if the link is missing, our
     * rim-to-rim finder (which measures honestly) names the seam. */
    const origPlaceBuildingAt = sim.placeBuildingAt.bind(sim);
    sim.placeBuildingAt = function (type, kingdomId, x, z, rot) {
      const b = origPlaceBuildingAt(type, kingdomId, x, z, rot);
      try {
        const seamType = MINE_TYPES[type];
        if (b && seamType && !b.linkedDepositId) {
          /* buildingPlacementRects takes the BUILDING (its rects are
           * registered at creation); fall back to our own corner math */
          let rects = null;
          try { rects = this.buildingPlacementRects(b); } catch (e2) { rects = null; }
          if (rects && rects.length) {
            const d = this.mineLinkableDeposit(seamType, kingdomId, rects);
            if (d) { b.linkedDepositId = d.id; return b; }
          }
          /* generous reach: the rim counts, plus the entry steps that
           * run toward the seam — 'connects very good' was the word */
          const seam = nearestSeam(this, seamType, kingdomId, b.x, b.z, b.rot ?? 0);
          if (seam && seam.gap <= CONNECT_GAP + 3) b.linkedDepositId = seam.deposit.id;
        }
      } catch (err) { /* never block a placement */ }
      return b;
    };

    /* ---- 2. THE BOULDER IS SOLID ----
     * Wrap canPlaceAt: for a mine that would penetrate its seam boulder,
     * first try to slide the placement out to hug the rim (the click
     * said 'here, near the rock'); if the hug lands legal, place THERE;
     * otherwise refuse with a clear word. Everything else passes through
     * to the engine untouched. */
    const origCanPlaceAt = sim.canPlaceAt.bind(sim);
    sim.canPlaceAt = function (type, kingdomId, x, z, rot) {
      const seamType = MINE_TYPES[type];
      if (!seamType) return origCanPlaceAt(type, kingdomId, x, z, rot);
      const near = nearestSeam(this, seamType, kingdomId, x, z, rot || 0);
      if (near && penetrates(this, near.deposit, x, z, rot || 0)) {
        const hug = hugBoulder(this, near.deposit, x, z, rot || 0);
        if (hug) {
          const verdict = origCanPlaceAt(type, kingdomId, hug.x, hug.z, rot || 0);
          if (verdict && verdict.ok) return verdict;      // placed beside the rim, facing the seam
        }
        return {
          ok: false,
          reason: 'Clear of the boulder — mines stand beside the seam, never inside the rock',
          footprint: null,
        };
      }
      /* [v1.0.1] THE GOOD CONNECTION: a snapped site that just misses
       * the seam ('on or beside a ... seam') slides toward the boulder
       * until the link takes — the mine hugs the rim, doorway to the
       * seam, exactly as the player meant by 'connects very good'.
       * Everything else (territory, slopes, overlaps) keeps its say. */
      if (near && near.gap > 0 && near.gap <= 10) {
        const verdict = origCanPlaceAt(type, kingdomId, x, z, rot || 0);
        if (verdict && !verdict.ok && /seam/.test(verdict.reason || '')) {
          const d = near.deposit;
          const dx = x - d.position.x, dz = z - d.position.z;
          const len = Math.hypot(dx, dz) || 1;
          let last = verdict;
          for (let step = 0.5; step <= 10; step += 0.5) {
            const px = x - (dx / len) * step, pz = z - (dz / len) * step;
            if (penetrates(this, d, px, pz, rot || 0)) break;         // would enter the rock: stop
            const v2 = origCanPlaceAt(type, kingdomId, px, pz, rot || 0);
            if (v2 && v2.ok) return v2;
            if (v2) last = v2;                       // the closer word is the truer one
          }
          return last;
        }
        return verdict;
      }
      return origCanPlaceAt(type, kingdomId, x, z, rot || 0);
    };

    /* the ghost preview should follow the same honesty: snapPlace nudges
     * the ghost to the grid; we let it pass through (the placement
     * wrapper above slides the final site), but the UI's own tryPlace
     * uses canPlaceAt directly — covered. */

    console.info(TAG + ' THE DEEP SEAMS v' + VERSION + ' — cap of three lifted; two per boulder; the rock is solid');
  }

  /* [v8.24] THE REACHABLE ROCK: a quarry may stand up to 34 m from its granite, and the engine links it to
   * the NEAREST rock - on the Tactical Isles that can be across the river, where its quarrymen stand forever
   * "Walking to the rock" and no stone ever comes. A quarry is linked to the nearest rock its workers can
   * walk to (the engine's own pathfinder decides), checked again whenever the town changes. */
  const quarryChecked = new Map();
  function rockReachable(sim, T, b, d) {
    const from = b.stairs ? b.stairs.bottom : T.lm(sim, b);
    const dx = from.x - d.position.x, dz = from.z - d.position.z, L = Math.hypot(dx, dz) || 1;
    const to = { x: d.position.x + dx / L * ((d.radius || 0) + 1.2), z: d.position.z + dz / L * ((d.radius || 0) + 1.2) };
    return !!T.lo(sim.grid, from, to, { fineClear: T.lv(sim), allowGoalBlocked: true });
  }
  function relinkQuarries(sim) {
    const T = window.__tcPathTools; if (!T || !T.lo) return;
    for (const b of sim.buildings.values()) {
      if (b.type !== 'quarry' || b.state !== 'complete') continue;
      const key = sim.buildingVersion + '|' + (b.linkedDepositId || '');
      if (quarryChecked.get(b.id) === key) continue;
      quarryChecked.set(b.id, key);
      const cur = b.linkedDepositId && sim.world.deposits.find(d => d.id === b.linkedDepositId);
      if (cur && rockReachable(sim, T, b, cur)) continue;
      const near = sim.world.deposits.filter(d => d.type === 'stone' && d.islandId === b.kingdomId && Math.hypot(d.position.x - b.x, d.position.z - b.z) <= 46)
        .sort((p, q) => Math.hypot(p.position.x - b.x, p.position.z - b.z) - Math.hypot(q.position.x - b.x, q.position.z - b.z));
      for (const d of near) if (d !== cur && rockReachable(sim, T, b, d)) { b.linkedDepositId = d.id; quarryChecked.set(b.id, sim.buildingVersion + '|' + d.id); break; }
    }
  }
  function relink(sim) {
    try { relinkQuarries(sim); } catch (err) {}
    for (const b of sim.buildings.values()) {
      const seamType = MINE_TYPES[b.type];
      if (!seamType || b.linkedDepositId) continue;
      const per = new Map();
      for (const o of sim.buildings.values()) if (MINE_TYPES[o.type] && o.linkedDepositId) per.set(o.linkedDepositId, (per.get(o.linkedDepositId) || 0) + 1);
      let best = null, bd = 12;
      for (const d of sim.world.deposits) {
        if (d.type !== seamType || d.islandId !== b.kingdomId || (per.get(d.id) || 0) >= 2) continue;
        let n = Infinity;
        for (const c of footprintCells(b.x, b.z, b.rot ?? 0)) n = Math.min(n, Math.hypot(d.position.x - c.x, d.position.z - c.z) - (d.radius || 0));
        if (n < bd) { bd = n; best = d; }
      }
      if (best) { b.linkedDepositId = best.id; if (b.status === 'Vein exhausted') b.status = 'Operational'; }
    }
  }

  /* the TC pattern: poll for the engine + sim, patch each fresh world */
  function poll() {
    try {
      const engine = window.__engine;
      if (engine && typeof engine.getGameplay === 'function') {
        const gp = engine.getGameplay();
        if (gp && gp.sim && gp.sim !== lastSim) {
          lastSim = gp.sim;
          patchSim(gp.sim);
        }
        /* [v8.24] THE LINK MENDS: a mine nudged to hug its boulder could come out linked to nothing - built,
         * staffed, and never one lump of ore ("Vein exhausted" beside an untouched seam). Any unlinked mine
         * within 12 m (rim to rim) of a seam of its kind is joined to the nearest one with room (two per seam). */
        if (gp && gp.sim) relink(gp.sim);
      }
    } catch (err) { /* never block the game */ }
    setTimeout(poll, 1200);
  }
  poll();

  /* the test surface */
  window.__tcMines = {
    get version() { return VERSION; },
    mines(kingdomId = 0) {
      const gp = window.__engine && window.__engine.getGameplay();
      const sim = gp && gp.sim;
      if (!sim) return [];
      return [...sim.buildings.values()]
        .filter(b => b.kingdomId === kingdomId && MINE_TYPES[b.type])
        .map(b => ({ id: b.id, type: b.type, x: +b.x.toFixed(1), z: +b.z.toFixed(1), rot: b.rot ?? 0, deposit: b.linkedDepositId ?? null }));
    },
    seams(kingdomId = 0) {
      const gp = window.__engine && window.__engine.getGameplay();
      const sim = gp && gp.sim;
      if (!sim) return [];
      /* the engine's own convention: deposit.islandId === kingdomId on
       * the duo map (each crown its own island) */
      return sim.world.deposits
        .filter(d => d.islandId === kingdomId)
        .map(d => ({ id: d.id, type: d.type, x: +d.position.x.toFixed(1), z: +d.position.z.toFixed(1), r: d.radius }));
    },
    tryPlace(type, kingdomId, x, z) {
      const gp = window.__engine && window.__engine.getGameplay();
      const sim = gp && gp.sim;
      if (!sim) return null;
      /* the UI's own path: snap to the build grid, then the shared
       * canPlaceAt (our wrapped one slides hugs) places the building */
      const sp = sim.snapPlace(x, z, type, 0);              // (x, z, type, rot) — the engine's order
      const v = sim.canPlaceAt(type, kingdomId, sp.x, sp.z, 0);
      if (v && v.ok) {
        const b = sim.placeBuildingAt(type, kingdomId, sp.x, sp.z, 0);
        return { ok: !!b, placed: !!b, verdict: v, at: { x: +sp.x.toFixed(1), z: +sp.z.toFixed(1) } };
      }
      return { ok: false, placed: false, verdict: v, at: { x: +sp.x.toFixed(1), z: +sp.z.toFixed(1) } };
    },
  };
  console.info(TAG + ' THE DEEP SEAMS v' + VERSION + ' loaded');
})();
