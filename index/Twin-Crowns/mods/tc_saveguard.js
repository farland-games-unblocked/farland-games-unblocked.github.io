/* =========================================================================
 * TWIN CROWNS — tc_saveguard.js — THE HONEST CHRONICLE (v1.0)
 *
 * THE BUG IT FIXES (reported: "delete the save, start a new kingdom, and
 * the deleted save still saves / the game loads terribly"):
 *
 * The engine keeps every chronicle in TWO vaults: localStorage
 * ('twincrowns.save.<slot>') and a deep IndexedDB vault ('twincrowns' /
 * 'saves') with an in-memory mirror called prefetchMap. The reader
 * (uf()) consults localStorage FIRST, then the deep vault's mirror.
 * Deleting a save removes the localStorage row and the IndexedDB row —
 * but NEVER the prefetchMap mirror. Any chronicle that ever lived in
 * the deep vault (localStorage full, or ~5-6k works outgrew it) rises
 * back as a GHOST after deletion: the menu still lists it, the game
 * still resumes it, and the player is thrown into a stale kingdom
 * instead of the fresh one they forged.
 *
 * THE FIX — a tombstone the reader already understands. uf() rejects
 * any payload whose version is not 1. So when a 'twincrowns.save.*'
 * key is removed from localStorage, this shim instead writes
 * { "tcTombstone": 1 } back: the slot reads as EMPTY forever after
 * (no ghost can rise from the deep vault, because localStorage now
 * answers first), and a future save simply overwrites the stone. The
 * engine's own save path (ug) overwrites the key wholesale, so stones
 * never block saving. The deep-vault row is deleted too, for a clean
 * house. No engine file is touched.
 *
 * Also hardened here: 'save.*' reads through the shim are plain
 * pass-throughs; only deletion is redefined.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcSaveguard) return;                     // double-load guard
  window.__tcSaveguard = { version: '1.0.0' };

  var PREFIX = 'twincrowns.save.';
  var STONE = JSON.stringify({ tcTombstone: 1 });       // version !== 1 -> uf() returns null

  /* delete the deep-vault row too (fire and forget; failures are
   * harmless because the tombstone already guards the read) */
  function clearDeepVault(key) {
    try {
      if (!window.indexedDB) return;
      var rq = window.indexedDB.open('twincrowns', 1);
      rq.onupgradeneeded = function () {
        try { rq.result.createObjectStore('saves'); } catch (e) {}
      };
      rq.onsuccess = function () {
        try {
          var db = rq.result;
          var tx = db.transaction('saves', 'readwrite');
          tx.objectStore('saves').delete(key);
          tx.oncomplete = function () { try { db.close(); } catch (e) {} };
        } catch (e) { try { rq.result.close(); } catch (e2) {} }
      };
      rq.onerror = function () {};
    } catch (e) { /* the stone is the guarantee; the vault is hygiene */ }
  }

  var origRemove = window.localStorage.removeItem.bind(window.localStorage);
  window.localStorage.removeItem = function (k) {
    try {
      if (typeof k === 'string' && k.indexOf(PREFIX) === 0) {
        /* a save slot: lay the tombstone instead of vanishing, so the
         * deep vault's mirror can never resurrect the deleted chronicle */
        window.localStorage.setItem(k, STONE);
        clearDeepVault(k);
        return;
      }
    } catch (e) {
      /* setItem can throw (quota/private mode): fall through to a plain
       * remove — better a rare ghost than a broken delete button */
    }
    return origRemove(k);
  };

  /* belt and braces: the engine's own ug() save path calls
   * __tcIDB.del(key) right after a successful localStorage.setItem —
   * that del must not somehow strip our stone (it cannot: it touches
   * IndexedDB only). Nothing else to guard. */

  try { console.info('[tc_saveguard] The Honest Chronicle v1.0.0 — deleted saves stay deleted'); } catch (e) {}
})();
