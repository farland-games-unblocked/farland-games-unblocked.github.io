/* =========================================================================
 * TWIN CROWNS — THE KINDLY HEAP (tc_frame.js)  v1.0
 * =========================================================================
 *
 * THE GARBAGE-PRESSURE LAYER — the realm mints less, so it never has to
 * stop and sweep.
 *
 *   THE SICKNESS. A grown realm runs hundreds of folk, and the renderers
 *   remembered each one's walking rhythm in Maps keyed by id — writing a
 *   Map's number value boxes a fresh HeapNumber, every set, every entity,
 *   every frame. Hundreds of citizens and soldiers meant tens of
 *   thousands of small mints per second of play: the young generation
 *   filled, and the collector stopped the world every few seconds to pay
 *   the bill. On a strong GPU this reads as pure mystery — the frame
 *   freezes while the card idles.
 *
 *   THE CURE, TWO SMALL COURTESIES. (1) The phase hashes the renderers
 *   derive from String(id) are remembered per renderer — the engine's own
 *   calls now land in the cache the chunk patch routes through. (2) The
 *   Maps that hold plain numbers are swapped, once per renderer, for
 *   shims that keep each entity's number in a long-lived slot and write
 *   it in place — nothing is boxed, nothing is minted. The values, the
 *   rhythms and every visible step are exactly what they always were.
 *
 * Boot pattern (the mods' house style): poll for the engine, dress the
 * renderers as they appear, follow them across world reloads. Outside a
 * world there is nothing to do — the lobby is never touched.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcFrameMod) return;                  // double-load guard

  const VERSION = '1.1';

  const S = {
    dressed: new WeakSet(),     // renderers already wearing the shims
    booted: false,
    shims: 0,
  };

  const log = (...a) => { try { console.info('[tc_frame]', ...a); } catch (e) {} };
  const warn = (...a) => { try { console.warn('[tc_frame]', ...a); } catch (e) {} };
  const safe = (fn) => { try { return fn(); } catch (err) { warn('guarded call failed:', err && err.message); return undefined; } };

  /* ------------------------------------------------------------------ *
   * 1. THE REMEMBERED HASH — window.__tcHashOf
   *    The engine's renderers derive a deterministic animation phase from
   *    an FNV-1a over String(id) (byte-identical math, kept here in step
   *    with the engine's own de()). The chunk patch calls this helper; the
   *    hash is computed once per entity and remembered on the renderer.
   * ------------------------------------------------------------------ */
  window.__tcHashOf = function (owner, id) {
    let m = owner.__tcHashes;
    if (!m) { m = owner.__tcHashes = new Map(); }
    let v = m.get(id);
    if (v === undefined) {
      let t = 0x811c9dc5, r = String(id ?? '');
      for (let i = 0; i < r.length; i++) { t ^= r.charCodeAt(i); t = Math.imul(t, 0x1000193) >>> 0; }
      v = t >>> 0;
      m.set(id, v);
      /* [v1.1] THE SWEPT HEAP: a long-lived renderer once remembered the
       * hash of every entity it ever saw — birth and death cycles just
       * piled entries. The cap keeps even a pathological owner honest;
       * the real sweep rides the shims' delete below. */
      if (m.size > 5000) m.clear();
    }
    return v;
  };

  /* ------------------------------------------------------------------ *
   * 2. THE LONG-LIVED SLOTS — number maps that never box on write
   *    A Map value must be a tagged reference, so writing a number into a
   *    Map mints a HeapNumber. The shim keeps each entity's number inside
   *    a tiny long-lived slot object and mutates the field in place —
   *    V8 holds the double unboxed, and the set allocates nothing.
   * ------------------------------------------------------------------ */
  function makeNumMapShim(orig, owner) {
    const inner = new Map();                       // id -> { v }
    const shim = {
      __tcNumShim: true,
      get(k) { const w = inner.get(k); return w ? w.v : undefined; },
      set(k, v) {
        let w = inner.get(k);
        if (w) { w.v = v; } else { inner.set(k, { v }); }
      },
      has(k) { return inner.has(k); },
      delete(k) {
        const had = inner.delete(k);
        /* [v1.1] an entity's remembered phase hash dies with it —
         * birth/death cycles once accumulated forever */
        if (had && owner && owner.__tcHashes) { try { owner.__tcHashes.delete(k); } catch (e) {} }
        return had;
      },
      clear() {
        inner.clear();
        if (owner && owner.__tcHashes) { try { owner.__tcHashes.clear(); } catch (e) {} }
      },
      keys() { return inner.keys(); },
      values() { return { [Symbol.iterator]: () => (function* () { for (const w of inner.values()) yield w.v; })() }; },
      entries() { return { [Symbol.iterator]: () => (function* () { for (const [k, w] of inner.entries()) yield [k, w.v]; })() }; },
      get size() { return inner.size; },
    };
    /* carry over whatever the original map held */
    if (orig instanceof Map) for (const [k, v] of orig) shim.set(k, v);
    return shim;
  }

  function shimField(owner, field) {
    if (!owner) return false;
    const cur = owner[field];
    if (!cur || cur.__tcNumShim) return false;     // absent or already dressed
    if (!(cur instanceof Map)) return false;       // not one of ours to dress
    try { owner[field] = makeNumMapShim(cur, owner); } catch (e) { return false; }
    return true;
  }

  /* ------------------------------------------------------------------ *
   * 3. Dressing — once per renderer, redone for a fresh world's renderer
   * ------------------------------------------------------------------ */
  function dress(gp) {
    let n = 0;
    const cr = gp.citizenRender, wr = gp.warRender;
    if (cr && !S.dressed.has(cr)) {
      S.dressed.add(cr);
      if (shimField(cr, 'stepPhase')) n++;
      if (shimField(cr, 'stepAmp')) n++;
      if (shimField(cr, 'headingCur')) n++;
    }
    if (wr && !S.dressed.has(wr)) {
      S.dressed.add(wr);
      if (shimField(wr, 'soldierHeading')) n++;
    }
    if (n > 0) S.shims += n;
    return n;
  }

  function ensure() {
    const engine = window.__engine;
    if (!engine || typeof engine.getGameplay !== 'function') return;
    const gp = safe(() => engine.getGameplay());
    if (!gp) return;
    dress(gp);
    S.booted = true;
  }

  const boot = () => { try { ensure(); } catch (err) { warn('boot', err && err.message); } };
  boot();
  setInterval(boot, 250);
  window.addEventListener('load', boot);

  /* ------------------------------------------------------------------ *
   * 4. Debug / test API
   * ------------------------------------------------------------------ */
  window.__tcFrameMod = {
    get version() { return VERSION; },
    get booted() { return S.booted; },
    get shims() { return S.shims; },
    hash(owner, id) { return window.__tcHashOf(owner, id); },
  };

  log('The Kindly Heap v' + VERSION + ' loaded — the mint is closed');
})();
