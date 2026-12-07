/* =========================================================================
 * TWIN CROWNS — tc_info.js — THE HERALD'S BOARD  (v1.3.0)
 * =========================================================================
 *
 * The lobby's "about the game" card — the version, the description, the
 * development status, the road ahead, the gate to the court (the
 * Discord invite), and the crown's covenant (the Terms & Conditions) —
 * standing in the title screen's bottom-left corner.
 *
 * v1.3.0 — THE SMALL SEAL. The wish: "add a terms and condition in the
 * lobby, as a small ui button, make sure it doesn't interfere with the
 * game's current ui, with the same artstyle." The covenant now rides
 * the badge row as one small amber pill — TERMS, beside the version
 * badge and the DISCORD pill — always visible while the lobby stands,
 * even when the board is folded. One click opens THE CROWN'S COVENANT:
 * a scrollable scroll in the board's own amber-and-stone theatre (the
 * same Cinzel headings, the same umber gradients, the same amber
 * rules), one layer above everything, closed by its X, its CLOSE
 * button, a click on the dimmed land behind it, or Escape (which the
 * scroll owns while it stands — the engine's menus never hear that
 * press). Every word of the covenant is read from __tcGameInfo.terms
 * (data/gameinfo.js — the ONE hand-editable file); a missing terms
 * block renders NOTHING, no dead pill, exactly as v1.2.0 played.
 *
 * v1.2.0 — THE OPEN GATE. The wish: "I want to add my Discord to this
 * game." The invite URL lives in data/gameinfo.js (the "discord" field)
 * and renders TWICE, both opening in a new tab so the game never loses
 * the player:
 *   - the DISCORD pill on the badge row — visible even when the board
 *     is folded, so the court is one click from the bare title screen;
 *   - the JOIN THE DISCORD gate button on the board itself, with the
 *     discordNote line under it.
 * A missing or malformed URL renders NOTHING — no dead button, no
 * error, the card plays exactly as v1.1.0 did.
 *
 * v1.1.0 — THE LOUD CUT. The first cut shipped the board folded behind
 * a click and — the real sin — switched itself OFF entirely on windows
 * under 700px tall, which is half the laptops in the land: to them
 * "nothing was added", because literally nothing was. This cut:
 *   - arrives OPEN. The whole board — version, about, IN DEVELOPMENT,
 *     FUTURE UPDATES, the farewell line — is on the screen the moment
 *     the title stands up. The badge can still fold it away, and the
 *     fold is remembered (localStorage) for that browser.
 *   - NEVER hides. Small windows get a slimmer cut of the same board
 *     (smaller type, tighter padding), never a missing one. The lobby
 *     keeps the centre; this card keeps the left edge.
 *
 * THE TEXT LIVES ELSEWHERE, ON PURPOSE. Every word the card says is read
 * from window.__tcGameInfo, which is loaded from data/gameinfo.js — a
 * plain, hand-editable file with no logic in it. To change what the
 * lobby says, edit data/gameinfo.js, bump its ?v= in index.html, re-zip.
 * This file only decides how the words are DRESSED and WHERE they stand.
 *
 * HOW IT BEHAVES
 *   - The card appears on the title screen (and the naming / world-setup
 *     screens — it belongs to the lobby, not to one panel of it), riding
 *     the engine's own "tc-lobby" event, the same signal tc_menu.js uses.
 *     It rides one LAYER ABOVE the lobby overlay itself (z-index 90 vs
 *     the menu's own stacking), so no engine screen can sit on it.
 *   - It never covers the menu: the lobby's buttons sit center-frame,
 *     the language picker bottom-right, and this card keeps to the
 *     bottom-left.
 *   - The moment a match begins, the lobby unmounts, "tc-lobby" fires
 *     with visible:false, and the card is gone — nothing of it lives
 *     in the game.
 *
 * SAFETY
 *   - Everything is wrapped defensively; any failure removes the card
 *     and the game plays exactly as before.
 *   - If data/gameinfo.js fails to load (or an older zip lacks it), the
 *     card simply never appears — no error, nothing half-drawn.
 *   - No engine internals are touched; this is a pure DOM layer.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcInfo) return;                    // double-load guard

  var VERSION = '1.3.1';
  var ID = 'tc-info-card';
  var FOLD_KEY = 'tc-info-folded';               // localStorage: player hid it
  var TID = 'tc-terms-scroll';                   // the covenant's scroll

  function info() {
    try { return window.__tcGameInfo || null; } catch (e) { return null; }
  }
  function safe(fn) { try { return fn(); } catch (e) { return undefined; } }
  function log() {
    try { console.info('%c[tc_info]', 'color:#d9b36c', Array.prototype.join.call(arguments, ' ')); } catch (e) {}
  }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* the Discord mark, inline SVG so no asset file is needed (v1.2.0) */
  var DISCORD_ICON =
    '<svg viewBox="0 0 127.14 96.36" xmlns="http://www.w3.org/2000/svg" ' +
    'style="width:100%;height:100%;display:block" aria-hidden="true">' +
    '<path fill="#cdd3f7" d="M107.19,29.49C98.94,23.32,90.08,19.35,81.53,17.09c-0.3,0.56-0.6,1.12-0.88,1.7' +
    'c-9.41-1.4-18.79-1.4-28.06,0c-0.27-0.58-0.57-1.15-0.88-1.7c-8.59,2.27-17.48,6.25-25.76,12.46C10.34,60.42,5.78,79.28,7.46,97.83' +
    'c9.02,6.65,17.75,10.69,26.34,13.37c2.08-2.87,3.94-5.9,5.55-9.07c-3.05-1.16-5.97-2.58-8.73-4.22c0.73-0.54,1.45-1.11,2.14-1.7' +
    'c17.18,8.04,35.79,8.04,52.78,0c0.7,0.61,1.41,1.18,2.14,1.7c-2.77,1.65-5.7,3.08-8.77,4.24c1.61,3.17,3.46,6.21,5.55,9.06' +
    'c8.6-2.68,17.34-6.71,26.37-13.36c1.44-21.53-4.15-40.34-17.17-58.32L107.19,29.49z M42.12,86.32c-5.1,0-9.29-4.72-9.29-10.51' +
    'c0-5.79,4.09-10.53,9.28-10.53c5.22,0,9.42,4.75,9.3,10.54C51.42,81.6,47.2,86.32,42.12,86.32z M85.07,86.32c-5.1,0-9.27-4.72-9.27-10.51' +
    'c0-5.79,4.08-10.53,9.27-10.53c5.22,0,9.43,4.75,9.31,10.54C94.35,81.6,90.15,86.32,85.07,86.32z"/></svg>';

  /* v1.3.0 — the covenant's seal: a small wax-seal mark, inline SVG in
   * the board's own line weight (no asset file needed), same stroke
   * grammar as the game's other small glyphs. */
  var SEAL_ICON =
    '<svg viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg" width="12" height="12" ' +
    'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
    'stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M12 8v6"/><path d="M9 11h6"/></svg>';

  /* ------------------------------------------------------------------ *
   * CSS — the lobby's own amber-and-stone theatre, verbatim recipes.
   * v1.1.0 THE SIN OF THE FIRST CUT: this array was built and then
   * never put into the document — the card rendered as a bare unstyled
   * div lost behind the lobby overlay, i.e. invisible. It is now
   * injected, idempotently, before the first render.
   * ------------------------------------------------------------------ */
  var CSS = [
    '#' + ID + ' { position: fixed; left: 18px; bottom: 18px; z-index: 90;',
    '  font-family: Alegreya, "TC Naskh", Georgia, "Times New Roman", serif;',
    '  color: #e7dcc3; user-select: none; max-width: min(420px, calc(100vw - 36px));',
    '  pointer-events: auto; }',
    '#' + ID + ' * { box-sizing: border-box; }',
    /* the badge — always visible while the lobby is up */
    '#' + ID + ' .tci-badge { display: flex; align-items: center; gap: 8px;',
    '  padding: 6px 12px; border-radius: 8px; cursor: pointer;',
    '  border: 1px solid rgba(180,130,54,.45);',
    '  background: linear-gradient(180deg, rgba(48,35,18,.86), rgba(30,22,11,.86));',
    '  box-shadow: 0 6px 24px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,220,150,.10);',
    '  transition: border-color .15s ease; }',
    '#' + ID + ' .tci-badge:hover { border-color: rgba(231,168,64,.75); }',
    '#' + ID + ' .tci-badge .v { font-family: Cinzel, Alegreya, Georgia, serif;',
    '  font-size: 11px; font-weight: 700; letter-spacing: .14em; color: #f2d492; }',
    '#' + ID + ' .tci-badge .dot { width: 5px; height: 5px; border-radius: 50%;',
    '  background: #e0a33c; box-shadow: 0 0 8px rgba(231,168,64,.8); }',
    '#' + ID + ' .tci-badge .st { font-size: 9px; letter-spacing: .22em;',
    '  color: #c9a45c; text-transform: uppercase; }',
    '#' + ID + ' .tci-badge .hint { margin-left: 2px; font-size: 9px; color: #8a7550; }',
    /* the badge row — badge + DISCORD pill side by side (v1.2.0) */
    '#' + ID + ' .tci-row { display: flex; align-items: stretch; gap: 8px;',
    '  flex-wrap: wrap; }',
    '#' + ID + ' .tci-badge { flex: 0 1 auto; min-width: 0; }',
    /* the DISCORD pill — always on screen while the lobby is up, even
     * when the board is folded; a real link, a real new tab */
    '#' + ID + ' .tci-dpill { display: flex; align-items: center; gap: 6px;',
    '  padding: 6px 12px; border-radius: 8px; cursor: pointer;',
    '  text-decoration: none; font-family: Alegreya, "TC Naskh", Georgia, serif;',
    '  border: 1px solid rgba(88,101,242,.55);',
    '  background: linear-gradient(180deg, rgba(66,72,120,.86), rgba(38,42,78,.86));',
    '  box-shadow: 0 6px 24px rgba(0,0,0,.45), inset 0 1px 0 rgba(160,170,255,.12);',
    '  transition: border-color .15s ease; }',
    '#' + ID + ' .tci-dpill:hover { border-color: rgba(114,137,218,.95);',
    '  background: linear-gradient(180deg, rgba(78,86,140,.92), rgba(48,53,96,.92)); }',
    '#' + ID + ' .tci-dpill .dl { flex: none; width: 14px; height: 14px;',
    '  display: inline-block; vertical-align: middle; }',
    '#' + ID + ' .tci-dpill .dt { font-size: 10px; font-weight: 700;',
    '  letter-spacing: .18em; color: #cdd3f7; text-transform: uppercase; }',
    /* the gate — JOIN THE DISCORD on the board itself (v1.2.0) */
    '#' + ID + ' .tci-gate { margin-top: 11px; display: flex; flex-direction: column;',
    '  gap: 4px; }',
    '#' + ID + ' .tci-gate a { display: flex; align-items: center; justify-content: center;',
    '  gap: 9px; padding: 9px 14px; border-radius: 8px; cursor: pointer;',
    '  text-decoration: none; font-family: Cinzel, Alegreya, Georgia, serif;',
    '  font-size: 11px; font-weight: 700; letter-spacing: .2em; color: #e8ecff;',
    '  text-transform: uppercase; border: 1px solid rgba(114,137,218,.65);',
    '  background: linear-gradient(180deg, rgba(66,72,120,.88), rgba(38,42,78,.88));',
    '  box-shadow: 0 8px 28px rgba(0,0,0,.5), inset 0 1px 0 rgba(160,170,255,.14);',
    '  transition: border-color .15s ease, filter .15s ease; }',
    '#' + ID + ' .tci-gate a:hover { border-color: rgba(132,152,240,.95);',
    '  filter: brightness(1.12); }',
    '#' + ID + ' .tci-gate a .dl { flex: none; width: 16px; height: 16px; }',
    '#' + ID + ' .tci-gate .gn { font-size: 10.5px; font-style: italic; color: #b39a6d;',
    '  text-align: center; line-height: 1.45; }',
    /* v1.3.0 — THE SMALL SEAL: the TERMS pill, third in the badge row.
     * The badge's own amber idiom (same radius, same shadow, same padding
     * rhythm as the version badge and the DISCORD pill), just a size
     * quieter: one word, one seal glyph. A BUTTON, not a link — the
     * covenant opens in the realm itself, never a new tab. */
    '#' + ID + ' .tci-tpill { display: flex; align-items: center; gap: 6px;',
    '  padding: 6px 12px; border-radius: 8px; cursor: pointer;',
    '  font-family: Alegreya, "TC Naskh", Georgia, "Times New Roman", serif;',
    '  border: 1px solid rgba(180,130,54,.45);',
    '  background: linear-gradient(180deg, rgba(48,35,18,.86), rgba(30,22,11,.86));',
    '  box-shadow: 0 6px 24px rgba(0,0,0,.45), inset 0 1px 0 rgba(255,220,150,.10);',
    '  transition: border-color .15s ease; }',
    '#' + ID + ' .tci-tpill:hover { border-color: rgba(231,168,64,.75); }',
    '#' + ID + ' .tci-tpill:focus-visible { outline: 2px solid rgba(231,168,64,.65);',
    '  outline-offset: 2px; }',
    '#' + ID + ' .tci-tpill .tt { font-size: 10px; font-weight: 700;',
    '  letter-spacing: .18em; color: #f2d492; text-transform: uppercase; }',
    '#' + ID + ' .tci-tpill .ts { flex: none; color: #c9a45c; display: inline-flex; }',
    /* v1.3.0 — THE CROWN'S COVENANT: the scroll the pill opens. The
     * board's own theatre verbatim — umber gradients, amber rules, Cinzel
     * headings — one layer above everything the lobby owns (z-index 120,
     * above the card's 90 and the hub's 46), centred, never wider than
     * 92vw nor taller than 82vh, so it never pushes or shifts any of the
     * engine's own UI. */
    '#' + TID + ' { position: fixed; inset: 0; z-index: 120;',
    '  display: flex; align-items: center; justify-content: center;',
    '  font-family: Alegreya, "TC Naskh", Georgia, "Times New Roman", serif;',
    '  color: #e7dcc3; user-select: text; }',
    '#' + TID + ' * { box-sizing: border-box; }',
    '#' + TID + ' .tct-mask { position: absolute; inset: 0;',
    '  background: rgba(10,7,4,.62); backdrop-filter: blur(2px);',
    '  animation: tctIn .16s ease-out; }',
    '#' + TID + ' .tct-scroll { position: relative; width: min(480px, 92vw);',
    '  max-height: min(600px, 82vh); display: flex; flex-direction: column;',
    '  border-radius: 12px; border: 1px solid rgba(180,130,54,.50);',
    '  background: linear-gradient(180deg, rgba(38,28,15,.96), rgba(22,16,8,.96));',
    '  box-shadow: 0 22px 64px rgba(0,0,0,.6), inset 0 1px 0 rgba(255,220,150,.10);',
    '  animation: tctIn .18s ease-out; overflow: hidden; }',
    '@keyframes tctIn { from { opacity: 0; } to { opacity: 1; } }',
    /* the head — Cinzel like the board's own tci-hd */
    '#' + TID + ' .tct-hd { display: flex; align-items: center;',
    '  justify-content: space-between; gap: 10px; padding: 14px 16px 10px;',
    '  border-bottom: 1px solid rgba(231,168,64,.25); }',
    '#' + TID + ' .tct-hd .ti { font-family: Cinzel, Alegreya, Georgia, serif;',
    '  font-size: 14px; font-weight: 700; letter-spacing: .18em; color: #f2d492;',
    '  text-shadow: 0 2px 12px rgba(0,0,0,.6); }',
    '#' + TID + ' .tct-hd .tx { flex: none; width: 26px; height: 26px; padding: 0;',
    '  display: inline-flex; align-items: center; justify-content: center;',
    '  border-radius: 7px; cursor: pointer; color: #c9a45c;',
    '  border: 1px solid rgba(180,130,54,.45); background: rgba(48,35,18,.7);',
    '  transition: border-color .15s ease, color .15s ease; }',
    '#' + TID + ' .tct-hd .tx:hover { border-color: rgba(231,168,64,.75);',
    '  color: #f2d492; }',
    '#' + TID + ' .tct-hd .tx:focus-visible { outline: 2px solid rgba(231,168,64,.65);',
    '  outline-offset: 2px; }',
    /* the body — the articles, a quiet scroll of their own */
    '#' + TID + ' .tct-bd { padding: 12px 16px 14px; overflow-y: auto;',
    '  scrollbar-width: thin; scrollbar-color: rgba(180,130,54,.5) transparent; }',
    '#' + TID + ' .tct-bd::-webkit-scrollbar { width: 8px; }',
    '#' + TID + ' .tct-bd::-webkit-scrollbar-thumb { background: rgba(180,130,54,.5);',
    '  border-radius: 4px; }',
    '#' + TID + ' .tct-intro { margin: 2px 0 4px; font-size: 11.5px; line-height: 1.5;',
    '  font-style: italic; color: #b39a6d; }',
    '#' + TID + ' .tct-upd { font-size: 9px; letter-spacing: .08em; color: #8a7550;',
    '  margin-bottom: 4px; }',
    '#' + TID + ' .tct-rule { height: 1px; margin: 8px 0;',
    '  background: linear-gradient(90deg, rgba(231,168,64,.55), rgba(231,168,64,.08)); }',
    /* one article — the roadmap row's own shape (tag + text, baseline) */
    '#' + TID + ' .tct-it { display: flex; gap: 9px; margin-top: 8px; align-items: baseline; }',
    '#' + TID + ' .tct-it .tag { flex: none; min-width: 22px; text-align: center;',
    '  font-family: Cinzel, Alegreya, Georgia, serif; font-size: 9.5px;',
    '  font-weight: 700; letter-spacing: .12em; color: #ffdf9e;',
    '  padding: 2px 6px; border-radius: 4px; border: 1px solid rgba(180,130,54,.45);',
    '  background: rgba(48,35,18,.6); }',
    '#' + TID + ' .tct-it .tx { font-size: 11.5px; line-height: 1.5; color: #d8cbb0; }',
    /* the CLOSE bar — the gate button's own recipe, amber this time */
    '#' + TID + ' .tct-ft { padding: 10px 16px 14px; border-top: 1px solid rgba(231,168,64,.25);',
    '  display: flex; justify-content: center; }',
    '#' + TID + ' .tct-close { display: flex; align-items: center; justify-content: center;',
    '  gap: 9px; padding: 9px 26px; border-radius: 8px; cursor: pointer;',
    '  font-family: Cinzel, Alegreya, Georgia, serif; font-size: 11px;',
    '  font-weight: 700; letter-spacing: .2em; color: #f2d492;',
    '  text-transform: uppercase; border: 1px solid rgba(231,168,64,.55);',
    '  background: rgba(231,168,64,.14);',
    '  box-shadow: 0 8px 28px rgba(0,0,0,.5), inset 0 1px 0 rgba(255,220,150,.14);',
    '  transition: border-color .15s ease, filter .15s ease; }',
    '#' + TID + ' .tct-close:hover { border-color: rgba(231,168,64,.9);',
    '  filter: brightness(1.12); }',
    '#' + TID + ' .tct-close:focus-visible { outline: 2px solid rgba(231,168,64,.65);',
    '  outline-offset: 2px; }',
    '@media (prefers-reduced-motion: reduce) { #' + TID + ' .tct-mask,',
    '  #' + TID + ' .tct-scroll { animation: none; } }',
    /* the board — on the screen from the first frame (v1.1.0: OPEN) */
    '#' + ID + ' .tci-board { display: block; margin-top: 8px; padding: 14px 16px 12px;',
    '  border-radius: 10px; border: 1px solid rgba(180,130,54,.40);',
    '  background: linear-gradient(180deg, rgba(38,28,15,.93), rgba(24,17,9,.93));',
    '  box-shadow: 0 14px 44px rgba(0,0,0,.55), inset 0 1px 0 rgba(255,220,150,.08);',
    '  animation: tciIn .18s ease-out; }',
    '#' + ID + '.folded .tci-board { display: none; }',
    '@keyframes tciIn { from { opacity: 0; transform: translateY(6px); }',
    '  to { opacity: 1; transform: none; } }',
    /* header */
    '#' + ID + ' .tci-hd { font-family: Cinzel, Alegreya, Georgia, serif;',
    '  font-size: 13px; font-weight: 700; letter-spacing: .18em; color: #f2d492;',
    '  text-shadow: 0 2px 12px rgba(0,0,0,.6); }',
    '#' + ID + ' .tci-sub { margin-top: 2px; font-size: 10.5px; color: #b39a6d;',
    '  letter-spacing: .04em; }',
    /* the ribbon */
    '#' + ID + ' .tci-rule { height: 1px; margin: 9px 0;',
    '  background: linear-gradient(90deg, rgba(231,168,64,.55), rgba(231,168,64,.08)); }',
    /* about paragraphs */
    '#' + ID + ' .tci-about p { margin: 0 0 7px; font-size: 12px; line-height: 1.5;',
    '  color: #d8cbb0; }',
    '#' + ID + ' .tci-about p:last-child { margin-bottom: 0; }',
    /* status stamp */
    '#' + ID + ' .tci-status { margin: 10px 0 4px; display: flex; align-items: center; gap: 8px; }',
    '#' + ID + ' .tci-status .b { font-family: Cinzel, Alegreya, Georgia, serif;',
    '  font-size: 10px; font-weight: 700; letter-spacing: .2em; color: #ffdf9e;',
    '  padding: 3px 9px; border-radius: 5px;',
    '  border: 1px solid rgba(231,168,64,.55); background: rgba(231,168,64,.14);',
    '  text-transform: uppercase; }',
    '#' + ID + ' .tci-status .n { font-size: 10.5px; font-style: italic; color: #b39a6d; }',
    /* roadmap */
    '#' + ID + ' .tci-rm { margin-top: 8px; }',
    '#' + ID + ' .tci-rm .cap { font-family: Cinzel, Alegreya, Georgia, serif;',
    '  font-size: 10px; font-weight: 700; letter-spacing: .22em; color: #c9a45c; }',
    '#' + ID + ' .tci-rm .it { display: flex; gap: 8px; margin-top: 6px; align-items: baseline; }',
    '#' + ID + ' .tci-rm .tag { flex: none; font-family: Cinzel, Alegreya, Georgia, serif;',
    '  font-size: 9px; font-weight: 700; letter-spacing: .12em; color: #ffdf9e;',
    '  padding: 2px 6px; border-radius: 4px; border: 1px solid rgba(180,130,54,.45);',
    '  background: rgba(48,35,18,.6); }',
    '#' + ID + ' .tci-rm .tx { font-size: 11.5px; line-height: 1.45; color: #d8cbb0; }',
    /* farewell + footer */
    '#' + ID + ' .tci-bye { margin-top: 10px; font-size: 12px; font-style: italic;',
    '  color: #e7c98a; }',
    '#' + ID + ' .tci-ft { margin-top: 7px; font-size: 9px; letter-spacing: .06em;',
    '  color: #8a7550; }',
    /* small windows: a SLIMMER cut of the same board — never a hidden
     * one (v1.1.0: the v1.0 display:none is gone for good) */
    '@media (max-width: 880px) { #' + ID + ' { left: 10px; bottom: 10px;',
    '  max-width: min(340px, calc(100vw - 20px)); }',
    '  #' + ID + ' .tci-board { padding: 10px 12px 9px; }',
    '  #' + ID + ' .tci-about p { font-size: 11px; } }',
    '@media (max-height: 760px) { #' + ID + ' { bottom: 10px; }',
    '  #' + ID + ' .tci-board { padding: 10px 12px 9px; max-height: calc(100vh - 70px);',
    '    overflow-y: auto; scrollbar-width: thin; }',
    '  #' + ID + ' .tci-about p { font-size: 11px; margin: 0 0 5px; }',
    '  #' + ID + ' .tci-rm .it { margin-top: 4px; } }',
    '@media (prefers-reduced-motion: reduce) { #' + ID + ' .tci-board { animation: none; } }'
  ].join('\n');

  function injectCss() {
    safe(function () {
      if (document.getElementById('tc-info-css')) return;
      var st = document.createElement('style');
      st.id = 'tc-info-css';
      st.textContent = CSS;
      document.head.appendChild(st);
    });
  }

  /* The board starts folded on new installs and remembers the player's choice. */
  function foldSaved() {
    return safe(function () {
      try { return localStorage.getItem(FOLD_KEY) !== '0'; } catch (e) { return true; }
    });
  }
  function saveFold(v) {
    safe(function () {
      try { localStorage.setItem(FOLD_KEY, v ? '1' : '0'); } catch (e) {}
    });
  }
  function applyFold(root, badge, folded, persist) {
    root.classList.toggle('folded', !!folded);
    badge.setAttribute('aria-expanded', folded ? 'false' : 'true');
    var hint = badge.querySelector('.hint');
    if (hint) hint.textContent = folded ? '\u25B8 about' : '\u25BE about';
    if (persist) saveFold(folded);
  }

  /* v1.2.0 — is the invite a link we can actually hand the browser?
   * Anything not starting with https:// (or http:// on localhost) renders
   * nothing: no dead button, no broken promise. */
  function validDiscord(u) {
    if (typeof u !== 'string') return false;
    u = u.trim();
    return /^https?:\/\//i.test(u) && !/\s/.test(u);
  }

  /* v1.3.0 — a covenant is only a covenant if it has articles. An empty
   * or missing terms block renders NOTHING — same rule as the Discord
   * gate: no dead pill, no broken promise. */
  function validTerms(t) {
    return !!(t && typeof t === 'object' && t.sections && t.sections.length);
  }

  /* ------------------------------------------------------------------ *
   * v1.3.0 — THE CROWN'S COVENANT, the scroll the pill opens. One
   * element in the body, above everything the lobby owns; closed by
   * its X, its CLOSE button, the dimmed land behind it, or Escape.
   * While the scroll stands, Escape belongs to IT (stopPropagation —
   * the engine's menus never hear that press, so nothing unpauses or
   * cancels behind the covenant). Pure DOM; nothing of the engine is
   * touched; a failure removes the scroll and the lobby plays on.
   * ------------------------------------------------------------------ */
  function closeTerms() {
    var sc = document.getElementById(TID);
    if (sc && sc.parentNode) sc.parentNode.removeChild(sc);
  }

  function openTerms() {
    var d = info();
    if (!d || !validTerms(d.terms)) return;
    injectCss();
    closeTerms();                                 // one scroll at a time
    safe(function () {
      var t = d.terms;
      var root = document.createElement('div');
      root.id = TID;
      root.setAttribute('role', 'dialog');
      root.setAttribute('aria-modal', 'true');
      root.setAttribute('aria-label', 'Terms & Conditions');

      var mask = document.createElement('div');
      mask.className = 'tct-mask';
      mask.addEventListener('click', closeTerms);
      root.appendChild(mask);

      var sc = document.createElement('div');
      sc.className = 'tct-scroll';
      sc.addEventListener('click', function (e) { e.stopPropagation(); });

      var head = document.createElement('div');
      head.className = 'tct-hd';
      head.innerHTML = '<span class="ti">THE CROWN\u2019S COVENANT</span>';
      var x = document.createElement('button');
      x.type = 'button';
      x.className = 'tx';
      x.title = 'Close';
      x.setAttribute('aria-label', 'Close the terms');
      x.innerHTML =
        '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" ' +
        'stroke-width="2.4" stroke-linecap="round" aria-hidden="true">' +
        '<path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>';
      x.addEventListener('click', closeTerms);
      head.appendChild(x);
      sc.appendChild(head);

      var bd = document.createElement('div');
      bd.className = 'tct-bd';
      var h = '';
      if (t.intro) h += '<div class="tct-intro">' + esc(t.intro) + '</div>';
      if (t.updated) h += '<div class="tct-upd">' + esc(t.updated) + '</div>';
      h += '<div class="tct-rule"></div>';
      h += t.sections.map(function (it) {
        if (!it || !it.text) return '';
        return '<div class="tct-it">' +
          (it.tag ? '<span class="tag">' + esc(it.tag) + '</span>' : '') +
          '<span class="tx">' + esc(it.text) + '</span></div>';
      }).join('');
      bd.innerHTML = h;
      sc.appendChild(bd);

      var ft = document.createElement('div');
      ft.className = 'tct-ft';
      var c = document.createElement('button');
      c.type = 'button';
      c.className = 'tct-close';
      c.textContent = t.close || 'CLOSE';
      c.addEventListener('click', closeTerms);
      ft.appendChild(c);
      sc.appendChild(ft);

      /* Escape is ours while the scroll stands — the lobby behind never
       * hears the press, so no menu cancels and nothing else closes. */
      root.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' || e.key === 'Esc') {
          e.stopPropagation();
          closeTerms();
        }
      });
      document.addEventListener('keydown', function (e) {
        if ((e.key === 'Escape' || e.key === 'Esc') && document.getElementById(TID)) {
          e.stopPropagation();
          closeTerms();
        }
      }, true);                                   // capture: first word, ours

      root.appendChild(sc);
      document.body.appendChild(root);
      c.focus();                                  // the CLOSE stands ready
    });
  }

  /* ------------------------------------------------------------------ *
   * Render — one pass over __tcGameInfo; missing fields simply vanish
   * ------------------------------------------------------------------ */
  function render() {
    var d = info();
    if (!d || !d.version) return;
    injectCss();                                  // v1.1.0: styles FIRST, always

    safe(function () {
      var old = document.getElementById(ID);
      if (old && old.parentNode) old.parentNode.removeChild(old);

      var root = document.createElement('div');
      root.id = ID;
      root.setAttribute('role', 'complementary');
      root.setAttribute('aria-label', 'About this game');

      /* the badge row: version badge + the DISCORD pill (v1.2.0) */
      var row = document.createElement('div');
      row.className = 'tci-row';

      var badge = document.createElement('button');
      badge.type = 'button';
      badge.className = 'tci-badge';
      badge.setAttribute('aria-expanded', 'true');
      badge.title = 'About this game — click to fold the board away';
      badge.innerHTML =
        '<span class="dot" aria-hidden="true"></span>' +
        '<span class="v">' + esc(d.version) + '</span>' +
        (d.status ? '<span class="st">' + esc(d.status) + '</span>' : '') +
        '<span class="hint">\u25BE about</span>';
      badge.addEventListener('click', function (e) {
        e.stopPropagation();
        applyFold(root, badge, !root.classList.contains('folded'), true);
      });
      row.appendChild(badge);

      if (validDiscord(d.discord)) {
        var pill = document.createElement('a');
        pill.className = 'tci-dpill';
        pill.href = d.discord.trim();
        pill.target = '_blank';
        pill.rel = 'noopener noreferrer';
        pill.title = 'Join the Twin Crowns Discord — opens in a new tab';
        pill.setAttribute('aria-label', 'Join the Twin Crowns Discord');
        pill.innerHTML =
          '<span class="dl" aria-hidden="true">' + DISCORD_ICON + '</span>' +
          '<span class="dt">DISCORD</span>';
        row.appendChild(pill);
      }

      /* v1.3.0 — THE SMALL SEAL: the TERMS pill, third in the badge row.
       * One small button in the row's own idiom — visible even when the
       * board is folded, exactly like the version badge and the DISCORD
       * pill — opening the covenant's scroll in place. */
      if (validTerms(d.terms)) {
        var tpill = document.createElement('button');
        tpill.type = 'button';
        tpill.className = 'tci-tpill';
        tpill.title = 'Terms & Conditions — the crown\u2019s covenant';
        tpill.setAttribute('aria-label', 'Open the Terms & Conditions');
        tpill.innerHTML =
          '<span class="ts" aria-hidden="true">' + SEAL_ICON + '</span>' +
          '<span class="tt">' + esc(d.terms.label || 'TERMS') + '</span>';
        tpill.addEventListener('click', function (e) {
          e.stopPropagation();
          openTerms();
        });
        row.appendChild(tpill);
      }
      root.appendChild(row);

      /* the board */
      var b = document.createElement('div');
      b.className = 'tci-board';
      var h = '';

      h += '<div class="tci-hd">TWIN CROWNS</div>';
      if (d.codename || d.released) {
        h += '<div class="tci-sub">' +
          (d.codename ? esc(d.version ? d.version + ' \u00b7 ' + d.codename : d.codename) : '') +
          (d.released ? (d.codename ? ' \u00b7 ' : '') + esc(d.released) : '') +
          '</div>';
      }
      h += '<div class="tci-rule"></div>';

      if (d.about && d.about.length) {
        h += '<div class="tci-about">' +
          d.about.map(function (p) { return '<p>' + esc(p) + '</p>'; }).join('') +
          '</div>';
      }

      if (d.status) {
        h += '<div class="tci-status"><span class="b">' + esc(d.status) + '</span>' +
          (d.statusNote ? '<span class="n">' + esc(d.statusNote) + '</span>' : '') +
          '</div>';
      }

      if (d.roadmap && d.roadmap.length) {
        h += '<div class="tci-rm"><div class="cap">FUTURE UPDATES</div>' +
          d.roadmap.map(function (it) {
            if (!it || !it.text) return '';
            return '<div class="it">' +
              (it.tag ? '<span class="tag">' + esc(it.tag) + '</span>' : '') +
              '<span class="tx">' + esc(it.text) + '</span></div>';
          }).join('') + '</div>';
      }

      if (d.farewell) h += '<div class="tci-bye">' + esc(d.farewell) + '</div>';

      /* v1.2.0 — THE OPEN GATE: the invite, prominent, on the board
       * itself, above the footer. */
      if (validDiscord(d.discord)) {
        h += '<div class="tci-gate">' +
          '<a href="' + esc(d.discord.trim()) + '" target="_blank" rel="noopener noreferrer">' +
          '<span class="dl" aria-hidden="true">' + DISCORD_ICON + '</span>' +
          '<span>JOIN THE DISCORD</span></a>' +
          (d.discordNote ? '<div class="gn">' + esc(d.discordNote) + '</div>' : '') +
          '</div>';
      }

      if (d.footer) h += '<div class="tci-ft">' + esc(d.footer) + '</div>';

      b.innerHTML = h;
      root.appendChild(b);

      /* v1.1.0: the board is OPEN the moment it stands up — unless this
       * browser told it to stay folded. No click required to be seen. */
      applyFold(root, badge, foldSaved(), false);

      document.body.appendChild(root);
    });
  }

  function remove() {
    safe(function () {
      var el = document.getElementById(ID);
      if (el && el.parentNode) el.parentNode.removeChild(el);
      closeTerms();                               // the covenant leaves with the lobby
    });
  }

  /* ------------------------------------------------------------------ *
   * Wiring — the engine's own lobby signal (same as tc_menu.js)
   * ------------------------------------------------------------------ */
  window.addEventListener('tc-lobby', function (ev) {
    var up = !!(ev && ev.detail && ev.detail.visible);
    if (up) render(); else remove();
  });

  /* the lobby may already be standing (script order, cached engine):
   * one quiet look, then a slow self-heal pulse. */
  function lobbyVisible() {
    return safe(function () {
      return !!document.querySelector('div[aria-label="Twin Crowns title"]');
    });
  }
  if (lobbyVisible() && info()) render();

  var checks = 0;
  var timer = setInterval(function () {
    checks++;
    if (checks > 40) { clearInterval(timer); return; }        // ~2 min, then trust the event
    if (lobbyVisible() && info() && !document.getElementById(ID)) render();
  }, 3000);

  window.__tcInfo = {
    version: VERSION,
    remove: remove,
    render: render,
    info: info,
    openTerms: openTerms,                        // v1.3.0: the covenant, on demand
    closeTerms: closeTerms,
    isFolded: function () {
      return safe(function () {
        var r = document.getElementById(ID);
        return !!(r && r.classList.contains('folded'));
      });
    }
  };

  log("The Herald's Board v" + VERSION + ' loaded — the covenant\u2019s seal rides the badge row');
})();
