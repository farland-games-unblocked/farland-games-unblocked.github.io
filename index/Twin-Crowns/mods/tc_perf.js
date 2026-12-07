/* =========================================================================
 * TWIN CROWNS — THE STEADY FRAME (tc_perf.js)  v1.2
 * =========================================================================
 *
 * THE PERFORMANCE LAYER — the realm draws itself in handfuls of calls.
 *
 *   THE SICKNESS. A grown realm is many hundreds of works, and the engine
 *   (well as it is built — every finished building is baked into ONE merged
 *   mesh) still draws each of them as its own draw call, twice over: once
 *   for the sun's shadow pass, once for the world. A world filled with
 *   walls and houses racks up 700-2000 draw calls a frame, and the main
 *   thread drowns in per-call bookkeeping — even a fast laptop sinks below
 *   its refresh, and an old one crawls. The adaptive governor, seeing the
 *   lag, thins the very resolution the player asked to keep.
 *
 *   THE CURE — THE BATCH EARTH. The moment a building is baked (merged,
 *   final, static forever after), its triangles no longer need a mesh of
 *   their own. This layer carries every finished work into great
 *   per-chunk beds of geometry — one merged mesh per 64-unit stretch of
 *   the realm — drawn (and shadowed) in ONE call apiece. A 700-work realm
 *   that cost 700 world calls + 700 shadow calls now costs a dozen.
 *
 *   NOTHING VISIBLE CHANGES. Same triangles, same material, same colours,
 *   same shadows — the batch IS the same geometry, transformed into world
 *   space by the building's own matrix, one draw call per chunk. What the
 *   camera cannot see is skipped per-chunk (frustum culling on a true
 *   chunk bounds); what the player must still click is preserved: each
 *   building's baked mesh stays where it was, turned INVISIBLE — and the
 *   engine's raycaster (which never checks visibility) still picks every
 *   wall, house and gate. Selection rings, ghosts, scaffolds, fires,
 *   banners and the portcullis of every gate live outside the bake and
 *   are untouched.
 *
 *   [v1.2 — THE LIGHT PROXY] The invisible baked mesh used to keep the
 *   building's FULL merged geometry alive as the pick proxy — a second,
 *   permanent copy of every triangle in the realm (~130 KB of JS-side
 *   memory per work; the tab died near 11-12k works). The proxy is now a
 *   shared 12-triangle box scaled to the work's own bounds: picks answer
 *   in box space (12 triangles instead of thousands), the merged geometry
 *   is disposed the moment its triangles are safe in their bed, and beds
 *   compact from their OWN arrays — the originals are never needed again.
 *   A 10k-work realm keeps ONE copy of its geometry, not two.
 *
 *   THE ACCOUNTING. Absorbing a finished work costs what its own bake
 *   already cost (one transformed copy, partial buffer upload). Losing one
 *   — demolished, felled by fire, refitted — compacts its chunk once, at
 *   most one chunk per frame, on the player's own click. Nothing per
 *   frame is spent but a glance at a queue.
 *
 * Boot pattern (the mods' house style): poll for the engine, patch the
 * live building renderer, follow it across world reloads. Outside a
 * world there is nothing to do and nothing is done — the lobby is never
 * touched.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcPerfMod) return;                    // double-load guard

  const VERSION = '1.3';
  const CHUNK = 64;              // world units per batch bed (560-world -> 9x9)
  const ABSORB_PER_FRAME = 25;   // how many finished works join the beds per frame
  const MIN_VERT_CAP = 4096;    // starting room per bed, doubles as it fills

  const S = {
    engine: null, gp: null, br: null,
    three: null,                // recovered THREE classes (see recoverThree)
    chunks: new Map(),          // "cx,cz" -> bed
    queue: [],                  // entries waiting to join their bed
    qHead: 0,                   // drain head — shift() off a 10k queue moved the world (v1.2)
    dirty: [],                  // beds needing one compaction pass
    patchedBrs: new WeakSet(),  // building renderers already wrapped
    booted: false,
  };

  const log = (...a) => { try { console.info('[tc_perf]', ...a); } catch (e) {} };
  const warn = (...a) => { try { console.warn('[tc_perf]', ...a); } catch (e) {} };
  const safe = (fn) => { try { return fn(); } catch (err) { warn('guarded call failed:', err && err.message); return undefined; } };

  function mil() { return S.gp && S.gp.sim && S.gp.sim.military; }

  /* ------------------------------------------------------------------ *
   * 1. THREE, recovered from the game's own objects (the walls mod's
   *    proven trick) — so every bed is an instance of the game's Mesh.
   * ------------------------------------------------------------------ */
  function recoverThree(br) {
    if (S.three) return true;
    let aMesh = null;
    for (const e of br.entries.values()) { if (e && e.baked && e.baked.geometry) { aMesh = e.baked; break; } }
    if (!aMesh) aMesh = br.group.children.find((c) => c && c.geometry && c.geometry.attributes && c.geometry.attributes.position) || null;
    if (!aMesh) return false;
    S.three = {
      Mesh: aMesh.constructor,                                   // the engine's own mesh subclass
      BufferGeometry: aMesh.geometry.constructor,
      Attr: aMesh.geometry.attributes.position.constructor,
      Sphere: null,
    };
    return true;
  }

  /* ------------------------------------------------------------------ *
   * 2. The beds — one merged geometry per chunk of the realm
   * ------------------------------------------------------------------ */
  function chunkKey(x, z) { return Math.floor(x / CHUNK) + ',' + Math.floor(z / CHUNK); }

  function makeBed(key, br) {
    const T = S.three;
    const geo = new T.BufferGeometry();
    const bed = {
      key,
      mesh: null,
      geo,
      cap: { v: MIN_VERT_CAP, i: MIN_VERT_CAP * 2 },
      used: { v: 0, i: 0 },
      pos: null, nrm: null, col: null, idx: null,   // typed arrays (sized at rebuild)
      records: new Map(),                            // building id -> record
      bounds: null,                                  // {minX..maxZ} world AABB of live records
      br,
    };
    return bed;
  }

  function bedMesh(bed) {
    const T = S.three, br = bed.br;
    if (bed.mesh) return bed.mesh;
    const m = new T.Mesh(bed.geo, br.sharedMat);
    m.name = 'tc_batch_' + bed.key;
    m.castShadow = true; m.receiveShadow = true;
    m.matrixAutoUpdate = false; m.updateMatrix();
    m.matrixWorldNeedsUpdate = true;
    m.frustumCulled = true;
    bed.mesh = m;
    br.group.add(m);
    return m;
  }

  /* full rebuild of one bed (growth + compaction share this one road).
   * [v1.2] Live records are copied from the bed's OWN arrays — their
   * baked originals are long disposed (THE LIGHT PROXY); only a record
   * still waiting for its first append falls back to its original
   * geometry, which absorbEntry guarantees is alive until then. */
  function rebuildBed(bed) {
    const T = S.three;
    let tv = 0, ti = 0;
    for (const rec of bed.records.values()) { tv += rec.vCount; ti += rec.iCount; }
    if (tv === 0) { disposeBed(bed); return; }
    /* [v1.2] 1.2x headroom, not 1.5x — at ten thousand works the slack
     * alone was hundreds of MB of never-used typed array */
    const capV = Math.max(MIN_VERT_CAP, Math.ceil(tv * 1.2) + 1024);
    const capI = Math.max(MIN_VERT_CAP * 2, Math.ceil(ti * 1.2) + 2048);
    const pos = new Float32Array(capV * 3), nrm = new Float32Array(capV * 3),
          col = new Float32Array(capV * 3), idx = new Uint32Array(capI), tag = new Float32Array(capV);   /* [claude] the finish tag rides along (glass, tilled earth) */
    TAGOUT = tag;
    let vAt = 0, iAt = 0;
    const min = { x: Infinity, y: Infinity, z: Infinity }, max = { x: -Infinity, y: -Infinity, z: -Infinity };
    for (const rec of bed.records.values()) {
      let keep = false;
      if (rec.vStart != null && bed.pos) {
        /* the slice path: this record's triangles already live in the
         * bed's own arrays — copy them across, re-base the indices */
        const vFrom = rec.vStart * 3, vN = rec.vCount * 3, iN = rec.iCount;
        pos.set(bed.pos.subarray(vFrom, vFrom + vN), vAt * 3);
        nrm.set(bed.nrm.subarray(vFrom, vFrom + vN), vAt * 3);
        col.set(bed.col.subarray(vFrom, vFrom + vN), vAt * 3);
        if (bed.tag) tag.set(bed.tag.subarray(rec.vStart, rec.vStart + rec.vCount), vAt);
        idx.set(bed.idx.subarray(rec.iStart, rec.iStart + iN), iAt);
        const base = vAt - rec.vStart;
        for (let k = 0; k < iN; k++) idx[iAt + k] += base;
        keep = true;
        const bb = rec.box;
        if (bb) {
          if (bb.minX < min.x) min.x = bb.minX; if (bb.minY < min.y) min.y = bb.minY; if (bb.minZ < min.z) min.z = bb.minZ;
          if (bb.maxX > max.x) max.x = bb.maxX; if (bb.maxY > max.y) max.y = bb.maxY; if (bb.maxZ > max.z) max.z = bb.maxZ;
        }
      } else {
        keep = copyInto(bed, rec, pos, nrm, col, idx, vAt, iAt, min, max);
      }
      rec.vStart = vAt; rec.iStart = iAt;
      if (!keep) { bed.records.delete(rec.id); continue; }
      vAt += rec.vCount; iAt += rec.iCount;
    }
    bed.pos = pos; bed.nrm = nrm; bed.col = col; bed.idx = idx; bed.tag = tag;
    bed.used = { v: vAt, i: iAt };
    bed.cap = { v: capV, i: capI };
    bed.bounds = { minX: min.x, minY: min.y, minZ: min.z, maxX: max.x, maxY: max.y, maxZ: max.z };
    /* fresh attributes (buffer identity changes — the GPU gets a new one) */
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.Attr(pos, 3));
    geo.setAttribute('normal', new T.Attr(nrm, 3));
    geo.setAttribute('color', new T.Attr(col, 3));
    geo.setAttribute('tcFinishTag', new T.Attr(tag, 1));
    geo.setIndex(new T.Attr(idx, 1));
    geo.setDrawRange(0, bed.used.i);
    setSphereFromBounds(geo, bed.bounds);
    const old = bed.geo;
    bed.geo = geo;
    if (bed.mesh) {
      bed.mesh.geometry = geo;
      bed.mesh.matrixWorldNeedsUpdate = true;
    } else {
      bedMesh(bed);
    }
    safe(() => { old.dispose(); });
  }

  /* append one building's baked geometry (already world-transformed by the
   * caller's copyInto) into the bed's arrays in place — the hot path. */
  function appendInPlace(bed, rec) {
    const needV = bed.used.v + rec.vCount, needI = bed.used.i + rec.iCount;
    if (needV > bed.cap.v || needI > bed.cap.i) return false;
    const b0 = bed.bounds;
    const min = { x: b0 ? b0.minX : Infinity, y: b0 ? b0.minY : Infinity, z: b0 ? b0.minZ : Infinity };
    const max = { x: b0 ? b0.maxX : -Infinity, y: b0 ? b0.maxY : -Infinity, z: b0 ? b0.maxZ : -Infinity };
    const bb = rec.box;                                   // pre-seed with the record's own box
    if (bb) {
      if (bb.minX < min.x) min.x = bb.minX; if (bb.minY < min.y) min.y = bb.minY; if (bb.minZ < min.z) min.z = bb.minZ;
      if (bb.maxX > max.x) max.x = bb.maxX; if (bb.maxY > max.y) max.y = bb.maxY; if (bb.maxZ > max.z) max.z = bb.maxZ;
    }
    if (!copyInto(bed, rec, bed.pos, bed.nrm, bed.col, bed.idx, bed.used.v, bed.used.i, min, max, true)) return false;
    rec.vStart = bed.used.v - rec.vCount;
    rec.iStart = bed.used.i - rec.iCount;
    bed.bounds = { minX: min.x, minY: min.y, minZ: min.z, maxX: max.x, maxY: max.y, maxZ: max.z };
    /* partial upload of just the appended slice */
    rangeUpload(bed, rec);
    setSphereFromBounds(bed.geo, bed.bounds);
    bed.geo.setDrawRange(0, bed.used.i);
    return true;
  }

  /* the copy kernel: one building's geometry, transformed by its own world
   * matrix, written into the bed's arrays at [vAt, iAt]. Returns success.
   * When `append` is true the arrays are the live bed arrays and the used
   * counters advance; otherwise the caller advances its own counters. */
  var TAGOUT = null;
  function copyInto(bed, rec, pos, nrm, col, idx, vAt, iAt, min, max, append) {
    const g = rec.geo, m = rec.matrix;
    if (!g || !g.attributes || !g.attributes.position) return false;
    const gp = g.attributes.position.array;
    const gn = g.attributes.normal ? g.attributes.normal.array : null;
    const gc = g.attributes.color ? g.attributes.color.array : null;
    const gt = g.attributes.tcFinishTag ? g.attributes.tcFinishTag.array : null, tg = append ? bed.tag : TAGOUT;
    const vCount = g.attributes.position.count;
    const e = m.elements;
    /* normal matrix = inverse-transpose of the upper 3x3 — for the game's
     * buildings this is rotation * uniform scale, so the rotation part
     * alone (renormalised below) is exact. */
    const n00 = e[0], n01 = e[4], n02 = e[8], n10 = e[1], n11 = e[5], n12 = e[9], n20 = e[2], n21 = e[6], n22 = e[10];
    for (let v = 0; v < vCount; v++) {
      const j = v * 3, o = (vAt + v) * 3;
      const x = gp[j], y = gp[j + 1], z = gp[j + 2];
      const wx = e[0] * x + e[4] * y + e[8] * z + e[12];
      const wy = e[1] * x + e[5] * y + e[9] * z + e[13];
      const wz = e[2] * x + e[6] * y + e[10] * z + e[14];
      pos[o] = wx; pos[o + 1] = wy; pos[o + 2] = wz;
      if (gn) {
        let nx = n00 * gn[j] + n01 * gn[j + 1] + n02 * gn[j + 2];
        let ny = n10 * gn[j] + n11 * gn[j + 1] + n12 * gn[j + 2];
        let nz = n20 * gn[j] + n21 * gn[j + 1] + n22 * gn[j + 2];
        const l = Math.hypot(nx, ny, nz) || 1;
        nrm[o] = nx / l; nrm[o + 1] = ny / l; nrm[o + 2] = nz / l;
      } else { nrm[o] = 0; nrm[o + 1] = 1; nrm[o + 2] = 0; }
      if (tg) tg[vAt + v] = gt && gt[v] === 3 ? 3 : 0;   /* only tilled earth: other finishes keep the look batches always had */
      if (gc) { col[o] = gc[j]; col[o + 1] = gc[j + 1]; col[o + 2] = gc[j + 2]; }
      else { col[o] = 1; col[o + 1] = 1; col[o + 2] = 1; }
      if (wx < min.x) min.x = wx; if (wx > max.x) max.x = wx;
      if (wy < min.y) min.y = wy; if (wy > max.y) max.y = wy;
      if (wz < min.z) min.z = wz; if (wz > max.z) max.z = wz;
    }
    /* indices — offset into this copy's vertex window */
    if (g.index) {
      const gi = g.index.array;
      for (let t = 0; t < g.index.count; t++) idx[iAt + t] = gi[t] + vAt;
    } else {
      for (let t = 0; t < vCount; t++) idx[iAt + t] = t + vAt;
    }
    if (append) { bed.used.v += vCount; bed.used.i += g.index ? g.index.count : vCount; }
    return true;
  }

  /* how many vertices / indices the record needs (from its geometry) */
  function countsOf(entry) {
    const g = entry.baked && entry.baked.geometry;
    if (!g || !g.attributes || !g.attributes.position) return null;
    return { v: g.attributes.position.count, i: g.index ? g.index.count : g.attributes.position.count };
  }

  /* plain-object bounds containers — Sphere.copy()/Frustum read .center.x/y/z
   * and .radius directly, so no THREE.Sphere instance is needed */
  function setSphereFromBounds(geo, b) {
    const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2, cz = (b.minZ + b.maxZ) / 2;
    const r = Math.max(Math.hypot(b.maxX - cx, b.maxY - cy, b.maxZ - cz), 1);
    geo.boundingSphere = { center: { x: cx, y: cy, z: cz }, radius: r };
    geo.boundingBox = { min: { x: b.minX, y: b.minY, z: b.minZ }, max: { x: b.maxX, y: b.maxY, z: b.maxZ } };
  }

  /* mark an appended slice of the live attributes for upload (partial when
   * this three supports it — r159+ does).
   *
   * [FIX v1.1 — THE VANISHING WORK] The engine's three.js uploads a buffer
   * only when attribute.version increments, and the needsUpdate setter is
   *  set needsUpdate(v) { if (v === true) this.version++ }  — so assigning
   * FALSE is a silent no-op: ranges piled up in updateRanges[] but the
   * version never moved, WebGLAttributes.update() took one look at
   * cached.version === attribute.version and skipped the upload entirely.
   * Every work appended to a bed after its first resident therefore never
   * reached the GPU — its own mesh had just been hidden, the batch held
   * only zeroes where its triangles should be, and the player watched
   * their brand-new house vanish the instant the builders packed up. The
   * first work in each 64-unit bed was safe (rebuildBed makes a fresh
   * buffer and the initial upload is whole-array), which is exactly why
   * some buildings stood and their neighbours evaporated.
   *
   * The cure is the usage three.js itself documents: queue the range, THEN
   * set needsUpdate = true so the version moves. The renderer merges the
   * ranges, uploads only the touched slices via bufferSubData, and clears
   * them — the partial upload this layer always intended. */
  function rangeUpload(bed, rec) {
    const geo = bed.geo;
    const attrs = ['position', 'normal', 'color', 'tcFinishTag'];
    for (const name of attrs) {
      const a = geo.attributes[name];
      if (!a) continue;
      const start = rec.vStart * a.itemSize, count = rec.vCount * a.itemSize;
      if (typeof a.addUpdateRange === 'function' && typeof a.clearUpdateRanges === 'function') {
        a.addUpdateRange(start, count);
        a.needsUpdate = true;   /* FIX: version must move or nothing uploads */
      } else {
        a.needsUpdate = true;
      }
    }
    const ai = geo.index;
    if (ai) {
      if (typeof ai.addUpdateRange === 'function') ai.addUpdateRange(rec.iStart, rec.iCount);
      ai.needsUpdate = true;     /* FIX: same for the index buffer */
    }
  }

  function disposeBed(bed) {
    safe(() => { if (bed.mesh && bed.mesh.parent) bed.mesh.parent.remove(bed.mesh); });
    safe(() => { bed.geo.dispose(); });
    if (bed.mesh) safe(() => { if (bed.mesh.geometry && bed.mesh.geometry === bed.geo) bed.mesh.geometry = null; });
    S.chunks.delete(bed.key);
  }

  /* ------------------------------------------------------------------ *
   * 3a. THE LIGHT PROXY (v1.2) — one shared 12-triangle box stands in
   *     for every absorbed work's pick mesh. The engine's disposeEntry
   *     honours the __tcShared mark and leaves it alone.
   * ------------------------------------------------------------------ */
  let sharedBox = null;

  function boxGeometryShared(T) {
    if (sharedBox) return sharedBox;
    const g = new T.BufferGeometry();
    /* unit box, half-extent 1, centred on the origin */
    const p = new Float32Array([
      -1, -1, -1,  1, -1, -1,  1, 1, -1, -1, 1, -1,
      -1, -1,  1,  1, -1,  1,  1, 1,  1, -1, 1,  1,
    ]);
    const i = new Uint16Array([
      0, 1, 2,  0, 2, 3,       /* -z */
      5, 4, 7,  5, 7, 6,       /* +z */
      4, 0, 3,  4, 3, 7,       /* -x */
      1, 5, 6,  1, 6, 2,       /* +x */
      3, 2, 6,  3, 6, 7,       /* +y */
      4, 5, 1,  4, 1, 0,       /* -y */
    ]);
    g.setAttribute('position', new T.Attr(p, 3));
    g.setIndex(new T.Attr(i, 1));
    g.boundingSphere = { center: { x: 0, y: 0, z: 0 }, radius: Math.sqrt(3) };
    g.boundingBox = { min: { x: -1, y: -1, z: -1 }, max: { x: 1, y: 1, z: 1 } };
    try { g.__tcShared = true; } catch (e) {}
    sharedBox = g;
    return g;
  }

  /* swap an absorbed entry's baked mesh onto the shared box, sized to
   * the work's own local bounds — then let the merged geometry go. */
  function swapToBoxProxy(entry) {
    const T = S.three;
    if (!T) return;
    const g = entry.baked.geometry;
    let bb = g.boundingBox;
    if (!bb) { safe(() => g.computeBoundingBox()); bb = g.boundingBox; }
    const box = boxGeometryShared(T);
    const m = entry.baked;
    const hx = bb ? Math.max(1e-3, (bb.max.x - bb.min.x) / 2) : 1,
          hy = bb ? Math.max(1e-3, (bb.max.y - bb.min.y) / 2) : 1,
          hz = bb ? Math.max(1e-3, (bb.max.z - bb.min.z) / 2) : 1;
    m.scale.set(hx, hy, hz);
    if (bb) m.position.set((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, (bb.min.z + bb.max.z) / 2);
    m.geometry = box;
    m.matrixAutoUpdate = false;
    safe(() => { m.updateMatrix(); m.matrixWorldNeedsUpdate = true; });
    /* the merged original dies here — its triangles are safe in the bed */
    if (g !== box) safe(() => { g.dispose(); });
    entry.__tcBoxProxy = true;
  }

  /* ------------------------------------------------------------------ *
   * 3. Absorb / release — a building joins its bed; a lost one leaves
   * ------------------------------------------------------------------ */
  function absorbEntry(br, entry) {
    if (!entry || !entry.baked || !entry.building) return false;
    const id = entry.building.id;
    if (!id || entry.__tcBed) return false;
    const c = countsOf(entry);
    if (!c || c.v <= 0) return false;
    const b = entry.building;
    /* the bed bakes WORLD space: take the entry group's own matrix
     * (buildings' parent group sits at the origin, and the bake froze
     * this matrix already) */
    if (entry.group.matrixAutoUpdate) safe(() => entry.group.updateMatrix());
    const key = chunkKey(b.x, b.z);
    let bed = S.chunks.get(key);
    if (!bed) { bed = makeBed(key, br); S.chunks.set(key, bed); }
    const rec = {
      id,
      geo: entry.baked.geometry,        /* alive only until first placement (v1.2) */
      matrix: entry.group.matrix.clone ? entry.group.matrix.clone() : entry.group.matrix,
      vCount: c.v, iCount: c.i,
      box: boxOf(entry),
      vStart: null, iStart: null,
    };
    bed.records.set(id, rec);
    if (!bed.pos) { rebuildBed(bed); }               // first resident builds the bed
    else if (!appendInPlace(bed, rec)) { rebuildBed(bed); }   // no room — one compaction
    if (rec.vStart == null) { bed.records.delete(id); return false; }
    entry.__tcBed = { key, br, id };
    /* [v1.2] the pick proxy becomes the light box; the merged geometry
     * is disposed — one copy of the realm's triangles lives on, in beds */
    safe(() => { swapToBoxProxy(entry); });
    rec.geo = null; rec.matrix = null;
    entry.baked.visible = false;                    // the box stays — as the pick proxy
    return true;
  }

  function boxOf(entry) {
    const g = entry.baked.geometry, m = entry.group.matrix, e = m.elements;
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    if (g.boundingBox) {
      const bb = g.boundingBox;
      for (const [x, y, z] of [
        [bb.min.x, bb.min.y, bb.min.z], [bb.max.x, bb.min.y, bb.min.z],
        [bb.min.x, bb.max.y, bb.min.z], [bb.max.x, bb.max.y, bb.min.z],
        [bb.min.x, bb.min.y, bb.max.z], [bb.max.x, bb.min.y, bb.max.z],
        [bb.min.x, bb.max.y, bb.max.z], [bb.max.x, bb.max.y, bb.max.z],
      ]) {
        const wx = e[0] * x + e[4] * y + e[8] * z + e[12];
        const wy = e[1] * x + e[5] * y + e[9] * z + e[13];
        const wz = e[2] * x + e[6] * y + e[10] * z + e[14];
        if (wx < minX) minX = wx; if (wx > maxX) maxX = wx;
        if (wy < minY) minY = wy; if (wy > maxY) maxY = wy;
        if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz;
      }
    } else {
      const b = entry.building;
      minX = b.x - 6; maxX = b.x + 6; minZ = b.z - 6; maxZ = b.z + 6; minY = b.y; maxY = b.y + 12;
    }
    return { minX, minY, minZ, maxX, maxY, maxZ };
  }

  function releaseEntry(entry) {
    const mark = entry && entry.__tcBed;
    if (!mark) return;
    entry.__tcBed = null;
    const bed = S.chunks.get(mark.key);
    if (!bed) return;
    bed.records.delete(entry.building ? entry.building.id : mark.id);
    if (bed.records.size === 0) { disposeBed(bed); return; }
    scheduleDirty(bed);                             // compaction, one per frame
  }
  function scheduleDirty(bed) {
    if (S.dirty.indexOf(bed) < 0) S.dirty.push(bed);
  }

  /* ------------------------------------------------------------------ *
   * 4. The frame hand — drains the queue, compacts one bed per frame
   * ------------------------------------------------------------------ */
  function maintenance() {
    let n = 0;
    while (S.qHead < S.queue.length && n < ABSORB_PER_FRAME) {
      const entry = S.queue[S.qHead++];      // v1.2: head-index drain, no shift()
      const br = S.br;
      if (!br || !br.entries) break;
      let live = false;
      try { live = !!entry && !!entry.baked && (!entry.building || br.entries.get(entry.building.id) === entry); } catch (e) { live = false; }
      if (live) { if (absorbEntry(br, entry)) n++; }
    }
    if (S.qHead >= S.queue.length) { S.queue.length = 0; S.qHead = 0; }
    if (S.dirty.length) {
      const bed = S.dirty.shift();
      if (bed && S.chunks.get(bed.key) === bed) rebuildBed(bed);
    }
  }

  /* ------------------------------------------------------------------ *
   * 5. Patching the building renderer (once per renderer)
   * ------------------------------------------------------------------ */
  function patchRenderer(br) {
    if (S.patchedBrs.has(br)) return;
    if (!recoverThree(br)) return;                    // meshes not ready — retry next tick
    S.patchedBrs.add(br);
    S.br = br;
    S.chunks = new Map();
    S.queue.length = 0; S.qHead = 0;
    S.dirty.length = 0;

    /* bake — a finished work joins its bed the moment it is merged. The
     * engine's bakeEntry returns nothing; the entry itself is the receipt. */
    const origBake = br.bakeEntry.bind(br);
    br.bakeEntry = function (entry) {
      const r = origBake(entry);
      try { if (entry && entry.baked && !entry.__tcBed) S.queue.push(entry); } catch (e) {}
      return r;
    };

    /* dispose — a lost work leaves its bed before its geometry dies */
    const origDispose = br.disposeEntry.bind(br);
    br.disposeEntry = function (entry) {
      try { releaseEntry(entry); } catch (e) {}
      return origDispose(entry);
    };

    /* update — the frame hand rides the engine's own call */
    const origUpdate = br.update.bind(br);
    br.update = function (dt) {
      const r = origUpdate(dt);
      try { maintenance(); } catch (e) { /* never stall the frame */ }
      return r;
    };

    /* whole-renderer disposal (leaving to title) — the beds go with it */
    const origDisposeAll = br.dispose.bind(br);
    br.dispose = function () {
      try {
        for (const bed of [...S.chunks.values()]) disposeBed(bed);
        S.queue.length = 0; S.qHead = 0; S.dirty.length = 0;
      } catch (e) {}
      return origDisposeAll();
    };

    /* worlds restored before this patch: their baked works queue too */
    for (const e of br.entries.values()) {
      if (e && e.baked && !e.__tcBed) S.queue.push(e);
    }
    log('batch layer armed for', br.entries.size, 'entries —', VERSION);
  }

  /* ------------------------------------------------------------------ *
   * 6. Boot — follow the engine across worlds
   * ------------------------------------------------------------------ */
  function ensurePatched() {
    const engine = window.__engine;
    if (!engine || typeof engine.getGameplay !== 'function') return;
    const gp = engine.getGameplay && engine.getGameplay();
    if (!gp || !gp.buildingRender) return;
    S.engine = engine; S.gp = gp;
    if (S.br && S.br !== gp.buildingRender) {
      /* a fresh world: the old beds died with the old renderer's dispose */
      S.br = gp.buildingRender;
    }
    if (!S.patchedBrs.has(gp.buildingRender)) patchRenderer(gp.buildingRender);
    S.booted = true;
  }

  const boot = () => { try { ensurePatched(); } catch (err) { warn('boot', err && err.message); } };
  boot();
  setInterval(boot, 250);
  window.addEventListener('load', boot);

  /* ------------------------------------------------------------------ *
   * 7. Debug / test API
   * ------------------------------------------------------------------ */
  window.__tcPerfMod = {
    get version() { return VERSION; },
    get booted() { return S.booted; },
    stats() {
      let beds = 0, recs = 0, verts = 0, idx = 0, queued = 0, dirty = 0;
      for (const bed of S.chunks.values()) {
        beds++;
        recs += bed.records.size;
        verts += bed.used.v; idx += bed.used.i;
      }
      queued = S.queue.length - S.qHead; dirty = S.dirty.length;
      return { beds, records: recs, vertices: verts, indices: idx, queued, dirty,
        standalone: [...(S.br ? S.br.entries.values() : [])].filter((e) => e && e.baked && e.baked.visible).length };
    },
    flushAll() { let n = 0; while (S.qHead < S.queue.length) { const e = S.queue[S.qHead++]; if (absorbEntry(S.br, e)) n++; } S.queue.length = 0; S.qHead = 0; return n; },
    rebuildAll() { let n = 0; for (const bed of [...S.chunks.values()]) { rebuildBed(bed); n++; } return n; },
    get sharedBox() { return sharedBox; },
    /* [v8.22] one work's own triangles, copied out of its bed (world space) - the Book of Works
     * draws a finished building from this. Null while the work is not yet bedded. */
    sliceGeometry(id) {
      const br = S.br, T = S.three, e = br && br.entries && br.entries.get(id), tb = e && e.__tcBed;
      const bed = tb && S.chunks.get(tb.key), rec = bed && bed.records.get(id);
      if (!T || !rec || rec.vStart == null || !bed.pos) return null;
      const v0 = rec.vStart, vn = rec.vCount, i0 = rec.iStart, n = rec.iCount;
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Attr(bed.pos.slice(v0 * 3, (v0 + vn) * 3), 3));
      g.setAttribute('normal', new T.Attr(bed.nrm.slice(v0 * 3, (v0 + vn) * 3), 3));
      g.setAttribute('color', new T.Attr(bed.col.slice(v0 * 3, (v0 + vn) * 3), 3));
      if (bed.tag) g.setAttribute('tcFinishTag', new T.Attr(bed.tag.slice(v0, v0 + vn), 1));
      const ix = new Uint32Array(n);
      for (let k = 0; k < n; k++) ix[k] = bed.idx[i0 + k] - v0;
      g.setIndex(new T.Attr(ix, 1));
      return { geometry: g, Mesh: T.Mesh, material: br.sharedMat };
    },
  };

  log('The Steady Frame v' + VERSION + ' loaded — waiting for a world to carry');
})();
