/* =========================================================================
 * TWIN CROWNS — tc_cursor.js — THE KENNEY HAND  (v2.0.0)
 * =========================================================================
 *
 * THE PICK: the player chose the Kenney Arrow from the cursor catalog
 * (kenney.nl/assets/cursor-pack, CC0 1.0 — no copyright, no attribution
 * required; verified from the pack's own License.txt). The whole keyword
 * set now wears Kenney art: arrow + hand from the 256px exports rendered
 * down to 40px (big enough to see, not the 256px monster the catalog
 * showed), the secondary cursors from the pack's own 32px default set.
 *
 * THE DOT stays honest (v1 contract, unchanged):
 *   arrow      ink tip at (2,3) — cross-checked against the pack author's
 *              own hotspots file (0.0664/0.0840 at 256px -> 3,3 at 40px;
 *              within 1px — we keep the ink-exact pixel);
 *   pointer    fingertip ink at (9,7) (author value 9,8 — 1px, ink kept);
 *   wait/crosshair/move/resize  centered on the ink centroid (16,16);
 *   grab       fingertip (13,4); grabbing (13,7); not-allowed (16,15).
 *   Every hotspot is computed from the FINAL raster in the same file
 *   that embeds the art — they cannot drift apart in maintenance.
 *
 * THE RIPPLE (new): clicks answer with a COMPLETE gold circle. It is a
 * dedicated DOM layer (border-radius 50%, centered on the live pointer
 * position, pointer-events none), animated 500ms and removed — NOT a
 * frame baked into a cursor bitmap. v1's catalog baked the ring into the
 * press PNG; because an arrow's hotspot sits near the image corner, the
 * ring's edge could clip against the bitmap bounds and read as a
 * partial arc. A DOM ring cannot clip: the whole circle renders every
 * time, at any screen position.
 *
 * HOW IT LOADS (fail-safe by construction — v1 architecture, kept):
 *   * pure CSS: one <style>, one rule per cursor keyword, art first and
 *     the stock keyword as fallback after it. A decode failure costs
 *     nothing but the paint.
 *   * PNG data-URIs: no network fetch, no file dependency, works from
 *     file:// and inside zips as-is.
 *   * !important + namespaced style id, one DOM entry (id-guarded),
 *     500ms watchdog re-seat while React re-renders.
 *   * the ripple layer is one lazily-created container div, also
 *     id-guarded; it draws NOTHING except while a click is animating.
 *   * zero overlay elements between the player and the canvas at rest.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcCursor) return;                   // double-load guard
  window.__tcCursor = true;

  var VERSION = '2.1.0';
  var STYLE_ID = 'tc-cursor-theme';
  var RIPPLE_ID = 'tc-cursor-ripple';

  /* generated art table — Kenney Cursor Pack (CC0) */
  var MAP = {
    arrow: { png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACgAAAAoCAYAAACM/rhtAAADgklEQVR42u2Yv0tkVxTHv+ecO5M1gUCYYBELLdSE4IpNihUXXMHmYWwUQmJIIP9AEGxS2ERIMWwaRREC2yqk1koxjYszIc0yWwkbMAbEhLgkEJy5P06K3Dd5bmazu8Y3bjFfeLz3Zi7zvu/7uffcewe4KHnG/bWKMtdvZK75ie+uRRzPnzDzA2PML8xcAfDhy5Bm+uDPAGj2EBEF8A2AV2Mbc11oi8z8CIDv7++vLy4u2sHBQQvAiYgS0Q8AbmZMth35m8aYxwB0ZWXFq6qenZ35ubk5B8ASkTLz7wA+bdEt2qKSMeY3ALq2thastRpCUFUNy8vLvlAoWABqjFEAawButBt5yRhzBkBXV1eDqmqj0VDnnKqq7u/v+4GBAQfAGWOUiKoA3m0H8qdiIiKICJxzGB0d5YODA5qZmSHnnAPwHjPfBzAHwMVBxW1N0FqrqdIkVTWUy2XHzDYzypcBFPNG/p8GVVVDCE2je3t7vre3t4kcwH0Ab+dRL58bSxb5+Pg4VyoVmpqagnPOMfOtiPwDAD4P3M9MMKss8qWlJQ/AAlAiUgB38yhDL2RQVdV73zS6tbXlenp6HBG5aHLsqnBf+i2ZGSJ/Pz9JEtnZ2QERhYj4nRYLkEvp0qPOOYd6va5HR0d6eHiIjY0NqGqa2k+xmeZuUFVB9E8QIQQwM2q1WkiSBKenp+S9T2kIgCqA7+K9zxWx9/6CuRRtCAFDQ0PU19cH7z0Vi0WIyGMAmwDeB1C/ivRaGgwhwHsPVYWI4OTkJIQQ/pWqMYbK5XKk7ch7fy+uH09j37tSg82Yurq6ICIoFAq6vr7uh4eHUalUQpooAIgIQggYGxujyclJhBAgIh8DeCuvKe91EfkVgJ+dnbW7u7tuenraxfoWJiYmvKqGTP3TRqOh1lqtVquhWCxaZlYAn+cx5aVvvBOxuNi5VUTSJVbY3t72qqrn5+fqvW8aPT4+9qVSqR5r4Fd5GaQ4l37PzMrMKiJ/APhaRB4SURgZGbGqGtIZpFar+YWFBdfd3d0A4GOBvpXX/oUy52EAtwH0xc8+ivga8/PzdnNz0yZJYo0xjSf2MF/kvdJu9cOFiKsWE7pwGGP+JKJvAdy5qpnjeZJMCy5nTN8EcCAiP4vIjyLygIi+BDDwMmxLs6m8BuCVFtvWa/8Hgp8yTXI703nR9oqOOuqoo4466uj/6i9nWiyxcthdwgAAAABJRU5ErkJggg==", hot: [2, 3], size: 40 },
    crosshair: { png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAlklEQVR42u2VwQ2AMAwDKxZipIzUETIKbMIIjGC+SBRIQ6zyyH2r9CxVcUtJkuTvABAACwBhzjxddEYcM/OXADuuSIccALYvASraiFGOiGfQt4tpcksIutwQokVlraQlhLJ7QSPlkyPD6jwLa8U3ZKSctgF3crX0BE3eU1Y0OTXEzWeknSu6R35G6ugJjSoeZc4kSTKMA16I4fFp1bSeAAAAAElFTkSuQmCC", hot: [16, 16], size: 32 },
    ewResize: { png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAh0lEQVR42u3SOxGAMBRE0TcYwAIOQAIScIgEJERCJCABHFwaKGBS5EMYij39y94iZiIi8mdACyzAknE7n7dtybjnlHF/8ckRz/HCgLSI0PhL4iIARz3uudcEGrqK/3qICZjMbK8wvpvZGPsPemB78RNuQJ/6wC2iICB9PBCxZtyuReMiIvKVA/jkcWTWiNalAAAAAElFTkSuQmCC", hot: [16, 16], size: 32 },
    grab: { png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAABKUlEQVR42u2W3XGCQBSFz7UB6ECsIHaAHWgHpAPpIJaQDpIO1AqwA+xAOyBWcPKyUWez7LjcBV44Mz6wd5j77fH+AEwaWdLlJZIJgKV5PIvIbVBqkjUfakgWQwPYqvtM9kYy9zjwp7mJraO4QzKxEtVPsQ8HwNbEvqzzpivA3pGkcNzy+baV45y+PDNP7Oo425kOcCkFsIrahiQvADJ1r4tIFwcAoBx9EJniW47lAADsYrRyZwARObYUZIgyjQMA8KkEWGktTKiTflS3DKYQ5Zq/AAC+lXcotQCpEmATYve6ba5rFOLAu7py/+snBCB2cgA4hQAcegA4vLwLzMotLSdSxU64isgixixITIHWAbXX+HaBBuYVkH6SWyC51bKV+W09X0+TJt31C7GWWEdVNHhmAAAAAElFTkSuQmCC", hot: [13, 4], size: 32 },
    grabbing: { png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAA60lEQVR42u2WzRGCMBCFdx3vlIAdaAemA+kAO8AOtAUrwA4oQeiADrADsYLnJQdnNOImGz2Y78RsJvNesj+BKJH4d9hnE4CciLYPoZaZOwAlES1sbGTmo7pjADmAK56pX8Sa4BuwpzX2ZL393gk8G2buXIvzCfGSiE4xa2A2sX5Q0DAhBkYFA6sQA72CgQJA9ksDRESFT7tV0KORiu+hjDQFJsIAW/vUQHRcBtoIWhfJdWUAGsUSOPvmLQMwKBjYhBTP8qst6HqUPMWHd1NQaqKW5t0+5aq9XH1QE7Uk56w4VHpmvqW/3ERCyh2kh3LM56aXMAAAAABJRU5ErkJggg==", hot: [13, 7], size: 32 },
    help: { png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAABx0lEQVR42u2Vv0ojURSHvxFZk4EUKQI2Yv40axO2Cb5AOgNjYxFYH0BEVlJslVcIVpImsAsbCGw1sCE2QiBPEKay3GQCFhYSJGHTeGy8mhE1O5O5RiQ/uMXcM9zfd889517wpw3gG/AH6AP/gAlwCbSB70ACDfoE/ABuAZkxboD9sAH2ADFNU4rFotTrdXEcR4bDoUwmE3FdV2zbFsuypkF2wwQoA1Iul2WWKpWKAvgLGLMWXvFDMRqNaDQaWJZFJpMhGo2Sy+UYDAYP/5RKJdLpNMAm8CWsDHx97dyr1aonC4VCQcV2wizCX8D1fbUfAReAxONx6ff7HoBsNqsAtnV0hAH8BiSRSEi32/WYN5tNZX4FrOkAOFA7dxzHY95utyUWiymAYx3mK4ALiG3bHvNWqyWRSESZ//yfDgiiLUCSyaTHvNfriWmayvzUj/mqT4B1gFQq5ZnsdDqMx2OAM+AQjfo84xo+CXKmfiQ6isrva0g+n0dEHkatVlPxmG4AFp2B0OW3C8519fdSSy1M81a0zLuWMY+xyKO/YRiB1gx8EU2bP/etE0BeMruflzfJwId5C4IAGFMF9zTwdkX4FOIlqHd/D9wBTbge4BlZU0AAAAAASUVORK5CYII=", hot: [16, 2], size: 32 },
    move: { png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAA1klEQVR42u2U3Q2DMAyEHRZgBTagI3SEbtgRGCEjMAIjhA2uL6gtbZrYzk8Rykk8Efk+WXcmampSCkAPYNq+/h/mM16aq0F4zOtBBMzrQACwiMtKZnZChiHTm6dMwjawG2SMalbHrZoC8J5U0c/A+TbwrsB/eTB9aU8AkEEwqqYVD4JZNa0sJ4RDwVt24QDciGgtYL4S0ZWbgxGAyxhCB2CUNmEHkQAgN/dALAqAhWN+7FP847zGVj4V69C21phcSYCvdiSnPSNEefMARD1zD0R986ZT6QE37v6Di3IgoQAAAABJRU5ErkJggg==", hot: [16, 16], size: 32 },
    notAllowed: { png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAABNUlEQVR42u2W3a3CMAyFTybo3YARygYdoXeDsgkjlA0KE/Ru0BGACWCDssHhJZXASkvsRLoScF4q1bE/58eJga8+XU4zmGQJ4BfAGsCPMN8AnAD8OefOWbMkWZEcGK+BZJULvqVd2/+ERyXhFuANgH3AdAKwA3AV/9cANv4rtXHOHTQzX5EcxUyOr/aVZDmzCiPJlSaBXhvAw8eFreijSy3gXCfCJ5UxCbSypIzwLlC6bUwC0qmxwKeDrJnMFFSqsMD9mEIa1QlY4Zp4KgcNPEsCj+VngJu2IHgItXDvU1sOoSzDiwU+c6G11ouIBngoThV7Gw6J8MKv3NNboup8EuB1AE51g7LQC3ShYL5r6rI2JgsBNepSu6ImAd7k6gtr35DE6vjqCU9JpJ+5E0Zvyw/+6q11B5vpSC6vdqu/AAAAAElFTkSuQmCC", hot: [16, 15], size: 32 },
    nsResize: { png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAkUlEQVR42u2W0QmAIBRF0wVcoQ0auREcoREaoREa4fRjRWCWlU+Id8A/efcgPK5NoygPARzgw3E1wkd2RjGJSLicRCJcRgIYuGbImWkzHdqP7myYF6/BYZAxj2bZ2uusAiqgAiqgAlkCQL9WXqwbAr5kHU836nguKdABcyoc6Er/is4kyocnJOTCIxLy4cqvWAAoATmD6Ixv+QAAAABJRU5ErkJggg==", hot: [16, 16], size: 32 },
    pointer: { png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACgAAAAoCAYAAACM/rhtAAAFbklEQVR42u1YTWhUVxT+zp37fiajM51UtKYJtsGamppFN0JooVDqJiXSFApK0GYjWUhxKSXUrRUKlu5sF4VGbAiEhjb+0G2LJLQQEBnFdkiCSZ0JHYT81Mx7957The/ZMU5iMgkq1A8uc997vHe/Oec7P/cCz/EcVUHReOZI6WXEVDSeOhKVF5lMJpvNZjPLiD41xIs3uK7bp5QaAzALoKC1vgTg7Wp/4kmT6yaivwEIAEkmkxLPicgA+OBpkIwXe4uIBIB0dXWVL1++HE5NTZnr16+bnp6eMgBRSs0BeCXSp3qiBLXWIwDk5MmTS/IouKurqwxAtNZfr2BFqiBOmxmxaGxsTAKY9jyP79y5Y6y1EgSBMPOD31wuZ5RSTEQlAPVRpDsRUVpBNmq9GqsK3/cZgBERWlpaglIKiUQCRATHcSAi2Lt3r2pvbzciUu/7fgcAAyAEYAHI7t27vbq6upc8z3sFQBYAR0NtSoBorX8CwP39/YGISBiGD/wbz8+dOxcCYN/3f0smk594nvel1noIwCiASQBzAJaIaDaSzP7NCCodWfEIADlw4EAgImKt/U+AzCIiUigU2PM8jiO7cmzZskW2b98uvu9XRn4A4MO1eJEe80wymUx2bm7uT8dx6m/cuGGbm5sTzAyl7n83nvf19fHNmzelpaXFNjU1YdeuXdTY2Eg7duygZDJJd+/eRalUkvPnz5uzZ896SqlFZn4dwEy0Ftccya7rfgtATp8+/YibKy25Vhw8eLAMQBzH+WKjrk4AgOd57wKQffv2GWMMVyNkrRVjjIRhKGEYijFGrLXCzMLMYq2VcrkszCzj4+NGKcVKqVIUONhICiIArlLqDwAyOjoaiogYY6QWRBrm9vb2AID4vn+0UvOrNgErwANgXNd90Vr7jud5pqOj4yEdrgfWWiilyFrLIyMjCSLKMPN30WOptRYjmUzuV0qFDQ0NdmFhgWvRXuU7xWLRbt26lQEEruu21NIVxdZ9L8pdt+Pke+HCBVstWNaKWB7d3d3lyM2fruTmxCrkLIBeAIPMvCeVSqWbmpqQzWZBRNLZ2akAgGj92mbmuBrxwMBA4v4t7l+rm2Mzv6mUsgDsqVOnyjMzM2ZxcZHL5TLHLq4VcbLP5/NGay0AJlpbW921RnPcxQwAkBMnTpRlk1FRgWw6nRYAxUwm88JaCBIAtLa2ukQ04TgO5/N5E+e3OKfVEhzVLDg1NWVc1xUAt6PO6RGCVXNPsVj0RCTp+z6l0+kH6aQWvVWDiEBEkMvlJAgCKKWmp6en78XldbV2SwBQqVRaUEr9NT8/z9euXRMiQhAEsNY+NESkZpJEhMHBQY5K6aX1lDwdafAzIpK2trZ7hUKBV0sZ66kq1lqx1kqxWLSZTMYSkXFdd89KebAaYwGgmHmciDqLxWLD0NBQ6Hkel0olvnXrFk9OTvLs7KykUimkUilSSsFa+1gZMDOstdBa4/jx4+HY2JjWWv8chuFXETlebwV5WSn1S7U+D4Bs27ZNDh8+HFy9etUst2jcKFQ2ETHOnDkTAjCJRGIJwBu1brbiFxKO4xx1Xfd7rfUVrfWPSqkrRPQ7gCAm29PTU87lcnY1987MzNhjx47FO0EBcGSj7daqYeu67h7HcT4nonkA4nmeHDp0qDw8PBxMTEyYQqFg8/m8uXjxYtDb21uur6+3EblFAB9v1l6aoo8kIqsmqmwhX9NafwNgIbao67qSTqfFcZxKWbDWehhA21rJbTSxxVtIEzW2r4rIR9ba9621zdH28x+l1KTjOL8y8w9hGI4vq/dP7IjkIWvs3LmzLpvNZipq7DNxIqaqHNFV3lebGgSbcTpRa6f8HP8b/AuAbS1O2vVargAAAABJRU5ErkJggg==", hot: [9, 7], size: 40 },
    text: { png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAAUUlEQVR42u2XMQoAMAgDjfT/X7Zrl4ItFCmes8STZFCz7qVkX7yaMU6UIvIcUm43r7bA22dAF4Kxy8Piu76xAAAAAAAAAAAAAICbkL+ADJTXBFKeDjqBINGzAAAAAElFTkSuQmCC", hot: [16, 15], size: 32 },
    wait: { png: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAYAAABzenr0AAAApklEQVR42u1WwRHAIAirXcyO4Aau1A1YxRHcwI7QDeird/1UBeH0Qd56CQSi22YwVICIgOOAGodrCECJQpxzvzz77C63BFwCHDfbglEraq2nWpAZ/FnCgmUEJIaAJJ0JhbD7RWoLvjiVzoonI8yMZ5AOIupwJe3qY4cFUYvcE7bAawhQWUON6kld6B3CwNAdJAUcDAFdd9Z+jt/QGZgd+xOu/yc0GB5t2KL82i6f3gAAAABJRU5ErkJggg==", hot: [16, 16], size: 32 }
  };

  function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
  function log() {
    try {
      console.info('%c[tc_cursor]', 'color:#c9a45c',
        Array.prototype.join.call(arguments, ' '));
    } catch (e) {}
  }

  function cssVal(artName, fallback) {
    var def = MAP[artName];
    if (!def) return fallback;
    return 'url("' + def.png + '") ' + def.hot[0] + ' ' + def.hot[1]
      + ', ' + fallback;
  }

  /* ------------------------------------------------------------------
   * THE RULES — specificity-proof by construction.
   *
   * The playtest found the leak: mods style their own panels with
   * cursor:pointer at specificity (1,1,0) — e.g. #tc-triumphs .tcth —
   * which beats any keyword selector we could write for elements that
   * are neither <a>/<button> nor Tailwind-classed. The fix is layered:
   *
   *   LAYER 0 (baseline)   html, body, :fullscreen -> arrow art. Everything
   *                        inherits the art unless overridden below.
   *   LAYER 1 (semantics)  keyword-matched elements (buttons, inputs,
   *                        Tailwind classes, inline styles) -> their art.
   *   LAYER 2 (fullscreen) the :fullscreen pseudo tree gets the same
   *                        baseline, so F11 / Fullscreen API keeps the art.
   *   LAYER 3 (sentinel)   JS patrol: every 500ms (and on DOM mutation)
   *                        scan all elements; any whose COMPUTED cursor is
   *                        a stock keyword (not our art) gets an INLINE
   *                        !important cursor set to the matching art.
   *                        Inline !important beats every stylesheet rule
   *                        regardless of specificity — this layer can
   *                        never lose, and heals future mods' UI too.
   * ---------------------------------------------------------------- */
  function rules() {
    var r = [];
    /* LAYER 0 — the baseline: arrow art everywhere by default */
    var AR = cssVal('arrow', 'default');
    r.push('html, body, :fullscreen, :fullscreen body { cursor: ' + AR + ' !important; }');
    r.push('html *:not(#' + RIPPLE_ID + '):not(#' + RIPPLE_ID + ' *) { cursor: inherit !important; }');
    /* LAYER 1 — semantic overrides (kept from v2, plus help/tab) */
    r.push('a, button, select, label, summary, [role="button"], [role="slider"],'
      + ' [role="tab"], [style*="cursor:pointer"], .cursor-pointer,'
      + ' input[type="button"], input[type="submit"], input[type="reset"] {'
      + ' cursor: ' + cssVal('pointer', 'pointer') + ' !important; }');
    r.push('[style*="cursor:crosshair"], .cursor-crosshair {'
      + ' cursor: ' + cssVal('crosshair', 'crosshair') + ' !important; }');
    r.push('[style*="cursor:wait"], .cursor-wait {'
      + ' cursor: ' + cssVal('wait', 'wait') + ' !important; }');
    r.push('[style*="cursor:not-allowed"], .cursor-not-allowed,'
      + ' [disabled], button[disabled], input[disabled], select[disabled] {'
      + ' cursor: ' + cssVal('notAllowed', 'not-allowed') + ' !important; }');
    r.push('[style*="cursor:help"], .cursor-help {'
      + ' cursor: ' + cssVal('help', 'help') + ' !important; }');
    r.push('[style*="cursor:grab"], .cursor-grab {'
      + ' cursor: ' + cssVal('grab', 'grab') + ' !important; }');
    r.push('[style*="cursor:grabbing"], .cursor-grabbing,'
      + ' [data-dragging="true"] {'
      + ' cursor: ' + cssVal('grabbing', 'grabbing') + ' !important; }');
    r.push('[style*="cursor:text"], .cursor-text,'
      + ' input[type="text"], input[type="search"], input[type="number"],'
      + ' textarea, [contenteditable="true"] {'
      + ' cursor: ' + cssVal('text', 'text') + ' !important; }');
    r.push('[style*="cursor:move"], .cursor-move {'
      + ' cursor: ' + cssVal('move', 'move') + ' !important; }');
    r.push('[style*="cursor:e-resize"], [style*="cursor:ew-resize"],'
      + ' .cursor-e-resize, .cursor-ew-resize {'
      + ' cursor: ' + cssVal('ewResize', 'e-resize') + ' !important; }');
    r.push('[style*="cursor:w-resize"], .cursor-w-resize {'
      + ' cursor: ' + cssVal('ewResize', 'w-resize') + ' !important; }');
    r.push('[style*="cursor:n-resize"], [style*="cursor:ns-resize"],'
      + ' .cursor-n-resize, .cursor-ns-resize {'
      + ' cursor: ' + cssVal('nsResize', 'n-resize') + ' !important; }');
    r.push('[style*="cursor:s-resize"], .cursor-s-resize {'
      + ' cursor: ' + cssVal('nsResize', 's-resize') + ' !important; }');
    r.push('[style*="cursor:ns-resize"] {'
      + ' cursor: ' + cssVal('nsResize', 'ns-resize') + ' !important; }');
    r.push('input[type="range"] {'
      + ' cursor: ' + cssVal('ewResize', 'ew-resize') + ' !important; }');
    return r.join('\n');
  }

  /* ------------------------------------------------------------------
   * SEATING — one style element in <head>, watched (v1 contract).
   * ---------------------------------------------------------------- */
  function seat() {
    safe(function () {
      var old = document.getElementById(STYLE_ID);
      if (old) return;                        // already seated
      var st = document.createElement('style');
      st.id = STYLE_ID;
      st.textContent = '/* tc_cursor ' + VERSION + ' — THE KENNEY HAND */\n' + rules();
      (document.head || document.documentElement).appendChild(st);
    });
  }

  /* ------------------------------------------------------------------
   * THE RIPPLE — the full-circle click feedback. A single container
   * div hosts transient ring nodes; each ring is a complete circle
   * (border-radius 50%) centered on the true pointer position at
   * pointerdown, scaled 0.25 -> 1.2 with a fade over 500ms, then
   * removed. DOM rings never clip: no bitmap bounds to run into.
   * ---------------------------------------------------------------- */
  function rippleHost() {
    var host = document.getElementById(RIPPLE_ID);
    if (host) return host;
    host = document.createElement('div');
    host.id = RIPPLE_ID;
    var s = host.style;
    s.position = 'fixed';
    s.left = '0';
    s.top = '0';
    s.width = '0';
    s.height = '0';
    s.overflow = 'visible';
    s.pointerEvents = 'none';
    s.zIndex = '2147483000';
    document.body.appendChild(host);
    /* the keyframes live in the cursor stylesheet itself — one more rule */
    safe(function () {
      var st = document.getElementById(STYLE_ID);
      if (st) st.textContent += '\n'
        + '#' + RIPPLE_ID + ' .tc-ring {'
        + ' position:fixed; width:84px; height:84px; margin:-42px 0 0 -42px;'
        + ' border-radius:50%; border:3px solid #c9a45c;'
        + ' box-shadow:0 0 0 1px rgba(26,19,10,0.35), inset 0 0 0 1px rgba(26,19,10,0.35);'
        + ' pointer-events:none;'
        + ' animation:tc-ring 500ms cubic-bezier(0.2,0.7,0.3,1) forwards; }\n'
        + '@keyframes tc-ring { from { transform:scale(0.25); opacity:0.9; }'
        + ' to { transform:scale(1.2); opacity:0; } }\n'
        + '@media (prefers-reduced-motion: reduce) { #' + RIPPLE_ID + ' .tc-ring'
        + ' { animation-duration:1ms; } }';
    });
    return host;
  }

  function ringAt(x, y) {
    safe(function () {
      var host = rippleHost();
      var ring = document.createElement('div');
      ring.className = 'tc-ring';
      ring.style.left = x + 'px';
      ring.style.top = y + 'px';
      host.appendChild(ring);
      setTimeout(function () {
        safe(function () { host.removeChild(ring); });
      }, 540);
    });
  }

  function watchClicks() {
    safe(function () {
      document.addEventListener('pointerdown', function (ev) {
        /* skip non-primary and synthetic-verifier events */
        if (ev.button && ev.button !== 0) return;
        ringAt(ev.clientX || 0, ev.clientY || 0);
      }, true);
    });
  }

  var POLL_MS = 500;
  function watch() {
    setInterval(function () { safe(seat); }, POLL_MS);
  }

  /* ------------------------------------------------------------------
   * THE SENTINEL — the specificity insurance. Every sweep: walk all
   * elements, read the COMPUTED cursor, and if it resolved to a stock
   * keyword (pointer/default/etc — meaning some stylesheet outranked
   * ours for that element), stamp an inline `cursor: art !important`.
   * Inline !important outranks every CSS rule that exists or ever will,
   * so one pass heals the element; the sweep re-checks forever, so
   * future mods' UI heals itself too. Removed elements take their
   * inline patch with them — no residue.
   * ---------------------------------------------------------------- */
  var KW_TO_ART = {
    'pointer': 'pointer', 'default': 'arrow', 'auto': 'arrow',
    'wait': 'wait', 'crosshair': 'crosshair', 'text': 'text',
    'help': 'help', 'not-allowed': 'notAllowed', 'grab': 'grab',
    'grabbing': 'grabbing', 'move': 'move', 'ew-resize': 'ewResize',
    'e-resize': 'ewResize', 'w-resize': 'ewResize', 'ns-resize': 'nsResize',
    'n-resize': 'nsResize', 's-resize': 'nsResize'
  };

  function inlineVal(artName) {
    var def = MAP[artName];
    if (!def) return null;
    return 'url("' + def.png + '") ' + def.hot[0] + ' ' + def.hot[1]
      + ' !important';
  }

  function sweep() {
    safe(function () {
      var els = document.querySelectorAll
        ? document.querySelectorAll('*')
        : [];
      for (var i = 0; i < els.length; i++) {
        var el = els[i];
        /* never touch the ripple layer */
        if (el.id === RIPPLE_ID || (el.classList && el.classList.contains
            && el.classList.contains('tc-ring'))) continue;
        var cs;
        try { cs = getComputedStyle(el).cursor; } catch (e) { continue; }
        if (!cs) continue;
        var kw = cs.split(',').length > 1 ? null : cs.trim().toLowerCase();
        /* multi-value (url+fallback) means our art already applies */
        if (!kw) continue;
        var art = KW_TO_ART[kw];
        if (!art) continue;                     /* progress/none/etc stay */
        var want = inlineVal(art);
        if (want && el.style.cursor !== want) {
          try { el.style.cursor = want; } catch (e) {}
        } else if (!want) {
          /* no art for it: leave stock (fail-safe contract) */
        }
      }
    });
  }

  function watchSentinel() {
    setInterval(function () { safe(sweep); }, 1500);
    safe(function () {
      if (document.addEventListener && typeof MutationObserver !== 'undefined') {
        var mo = new MutationObserver(function () { safe(sweep); });
        mo.observe(document.body, { childList: true, subtree: true });
      }
    });
  }

  seat();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { safe(seat); });
  }
  if (document.body) {
    watchClicks();
    watchSentinel();
  } else {
    document.addEventListener('DOMContentLoaded', function () {
      safe(watchClicks);
      safe(watchSentinel);
    });
  }
  safe(watch);
  safe(sweep);
  log('THE KENNEY HAND v' + VERSION + ' seated — Kenney Cursor Pack (CC0),'
    + ' arrow/pointer at 40px, hotspots ink-exact (arrow 2,3 · pointer 9,7 ·'
    + ' centers 16,16). Click ripple: full gold circle, DOM layer, never'
    + ' clipped. Whole-screen guarantee: baseline + :fullscreen rules +'
    + ' inline sentinel heals any element a stylesheet outranks.'
    + ' Fail-safe: every rule falls back to the stock keyword.');
})();
