/* =========================================================================
 * TWIN CROWNS — THE ANSWERING EYE  (tc_ui.js)  v1.2.0
 * =========================================================================
 *
 * The courtesy layer, v1.2.0 — THE SAME BREATH. v1.1.0 taught the hand
 * its manners (the world keeps its peace; the bar answers on hover) —
 * but every answer came a breath late: the engine drew the HUD's facts
 * on a 2.5 Hz poll, so a click on a work waited up to 400 ms before its
 * dialog stood there, and the bar's own card kept a 200 ms hesitation
 * before showing. v1.2.0 answers in the same breath as the question:
 *
 *   THE QUICKENED CARD — the build bar's story no longer hesitates: 80 ms
 *     to show (still sweep-proof — a passing hand crosses a button in
 *     under 80 ms and never wakes a card), and the parting grace stays
 *     250 ms so a hand moving up to read keeps the card.
 *
 *   (The engine's own dialogs — the click's full answer — are made
 *   same-breath too, by the v5.9.12 engine patch: the selection and its
 *   whole snapshot land in one render with the click itself.)
 *
 * v1.1.0 — THE STILL HAND. v1.0.0 taught the HUD to answer where the
 * question was asked — and let the world itself answer too: every time
 * the hand crossed a standing work on its way somewhere else, up rose a
 * card beside the cursor. Crossing one's own kingdom became a slideshow;
 * every wall, well and tavern spoke unbidden. The world now keeps its
 * peace. A work in the world answers only to a deliberate click — the
 * engine's own full dialog (workers, orders, upgrades) exactly where it
 * always stood, untouched — and the hover-answers belong to the UI alone:
 *
 *   THE WILLING CARD — hover a card in the build bar and its whole
 *     story shows above the bar (what it is, what it costs, where it
 *     may stand); click still arms the tool, but the story no longer
 *     lingers over the map while you place the work. The engine's own
 *     clicked-into-place information dialog is retired from the live
 *     game (the hover card carries everything it said).
 *
 *   THE PARTING HAND — arming ANY tool lays down whatever work was
 *     pinned: the moment a ghost rises, the bottom-left dialog is
 *     already gone, and every click lands on the map.
 *
 *   THE CLEAR LANE — the engine's own toast warnings (top centre) step
 *     down a hand's width below the threat chip, and while the engine's
 *     tall left-rail panels (the trades, the ledger, the settings) stand
 *     open, every rail resident of ours — the ambition band, the trials
 *     button, the pulse — steps aside and returns the moment they close.
 *
 * House rules, kept: the lobby is never touched; nothing inside _next/
 * is touched; the engine's own palette, dialogs and colours are used
 * verbatim (the cold-steel skin, Cinzel and Alegreya); every action
 * wraps in safe(); per-instance hooks only. Reachable for testing
 * through window.__tcUi.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcUi) return;                     // double-load guard

  const VERSION = '1.3.0';
  const POLL_MS = 400;
  const PALETTE_DELAY_MS = 80;                   // quickened: near-instant, still sweep-proof

  /* ------------------------------------------------------------------ *
   * State
   * ------------------------------------------------------------------ */
  const S = {
    engine: null, gameplay: null, sim: null, interaction: null,
    ready: false, lobbyUp: null,                  // tc-lobby signal
    uiBuilt: false,
    palBtn: null, palTimer: null, palGrace: null,
    railHooked: false, railWatch: false, railTop: null,
  };

  window.addEventListener('tc-lobby', function (ev) {
    S.lobbyUp = !!(ev && ev.detail && ev.detail.visible);
    if (S.lobbyUp) { teardown(); }
  });

  /* ------------------------------------------------------------------ *
   * Small helpers (the module layer's own conventions)
   * ------------------------------------------------------------------ */
  function safe(fn) { try { return fn(); } catch (err) { return undefined; } }
  function log() { try { console.info('%c[tc_ui]', 'color:#9cc3e8', ...arguments); } catch (err) {} }
  function warn(tag, err) { try { console.warn('[tc_ui]', tag, err && err.message); } catch (e) {} }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  /* ==================================================================== *
   * SECTION 1 — CSS (the engine's own cold-steel recipe, verbatim)
   * ==================================================================== */
  const CSS = [
    '#tc-ui { position: fixed; inset: 0; pointer-events: none; z-index: 46;',
    '  font-family: Alegreya, "TC Naskh", Georgia, "Times New Roman", serif; }',
    '#tc-ui * { box-sizing: border-box; }',

    /* ---- THE WILLING CARD: the build bar's own story, above the bar ---- */
    '#tc-ui .tcup { position: fixed; left: 0; top: 0; width: 300px;',
    '  border-radius: 9px; border: 1px solid #92b2d442;',
    '  background-color: #151f2ff2;',
    '  background-image: linear-gradient(180deg, #ffffff0e 0%, #fff0 34%);',
    '  backdrop-filter: blur(12px);',
    '  box-shadow: inset 0 1px 0 #ffffff1a, inset 0 0 0 1px #92b2d412,',
    '    0 12px 44px rgba(3,8,18,0.55);',
    '  color: #dde8f4; padding: 8px 11px 9px; user-select: none;',
    '  animation: tcuhIn .14s ease-out; }',
    '@keyframes tcuhIn { from { opacity: 0; } to { opacity: 1; } }',
    '#tc-ui .tcup .h { display: flex; align-items: center; gap: 7px; }',
    '#tc-ui .tcup .h .t { font-family: Cinzel, Alegreya, Georgia, serif;',
    '  font-size: 11.5px; font-weight: 700; letter-spacing: .1em; color: #f3f7fd; }',
    '#tc-ui .tcup .h .k { margin-left: auto; font-family: Geist, Inter, Arial, sans-serif;',
    '  font-size: 8.5px; font-weight: 600; letter-spacing: .08em; color: #9fb1c6;',
    '  border: 1px solid #92b2d429; border-radius: 4px; padding: 1px 5px; }',
    '#tc-ui .tcup .h .lock { margin-left: auto; font-size: 8.5px; font-weight: 700;',
    '  letter-spacing: .08em; color: #9cc3e8; border: 1px solid #84c4ff47;',
    '  border-radius: 4px; padding: 1px 5px; background: #223a5a8c; }',
    '#tc-ui .tcup .d { font-size: 10.5px; line-height: 1.45; color: #c2d0df; margin-top: 5px; }',
    '#tc-ui .tcup .c { display: flex; align-items: center; gap: 7px; margin-top: 7px;',
    '  padding-top: 6px; border-top: 1px solid #92b2d429; }',
    '#tc-ui .tcup .c span { font-size: 9px; color: #9fb1c6; }',
    '#tc-ui .tcup .c .cost { display: flex; align-items: center; gap: 5px;',
    '  font-size: 9.5px; font-variant-numeric: tabular-nums lining-nums; }',
    '#tc-ui .tcup .c .cost svg { width: 10px; height: 10px; }',

    /* ---- THE CLEAR LANE: warnings never covered, rail yields to the engine ---- */
    /* the engine's toast lane steps below the threat chip (top 118) so
     * nothing in the centre column ever covers a warning — and below
     * whatever the trials lane has stacked beneath its chip
     * (--tc-lane-extra, raised by tc_trials' syncLane) */
    'body.tc-ui-live div.fixed.top-\\[124px\\] { top: calc(152px + var(--tc-lane-extra, 0px)) !important; }',
    /* the engine's clicked-in build-information dialog is retired in play:
     * the hovering card above the bar carries everything it said, and it
     * leaves when the hand does */
    'body.tc-ui-live div[role="dialog"][aria-label$=" information"] { display: none !important; }',
    /* while the engine's own tall left-rail panels stand open, the whole
     * shared left column steps aside and returns the moment they close
     * (tc_rail carries the same rule — this is the belt to its braces;
     * the element rules cover a rail-less fallback mount) */
    'body.tc-engine-rail-open #tc-rail-left,',
    'body.tc-engine-rail-open #tct-hud,',
    'body.tc-engine-rail-open #tct-panel,',
    'body.tc-engine-rail-open .tct-btn,',
    'body.tc-engine-rail-open .tct-panel,',
    'body.tc-engine-rail-open #tcn-panel { display: none !important; }',
    '@media (max-width: 700px) { #tc-ui .tcup { width: 250px; } }',
  ].join('\n');

  function ensureUI() {
    if (S.uiBuilt) return;
    safe(() => {
      const r = document.createElement('div');
      r.id = 'tc-ui';
      const st = document.createElement('style');
      st.textContent = CSS;
      r.appendChild(st);
      document.body.appendChild(r);

      const ph = document.createElement('div');
      ph.className = 'tcup';
      ph.id = 'tcu-palette';
      ph.style.display = 'none';
      r.appendChild(ph);
    });
    S.uiBuilt = true;
  }

  function teardown() {
    S.ready = false;
    S.sim = null;
    hidePalette();
    safe(() => document.body.classList.remove('tc-ui-live', 'tc-engine-rail-open'));
  }

  /* ==================================================================== *
   * SECTION 2 — BOOT & PATCHING (the module layer's own conventions)
   * ==================================================================== */
  function ensurePatched() {
    const e = window.__engine;
    if (!e) return;
    S.engine = e;
    const lobbyUp = S.lobbyUp === true || (S.lobbyUp == null && !e.matchBegun);
    const gp = safe(() => e.gameplay);
    if (!gp || !gp.sim || lobbyUp) { if (S.ready) teardown(); return; }

    const sm = gp.sim;
    if (S.sim === sm && S.ready) { tickRail(); return; }

    S.gameplay = gp;
    S.sim = sm;
    S.ready = true;
    ensureUI();
    safe(() => document.body.classList.add('tc-ui-live'));
    hookInteraction();
    hookPalette();
    watchRail();
    tickRail();
    log('The Answering Eye v' + VERSION + ' is watching the bar');
  }

  /* THE PARTING HAND — arming any tool lays the pinned work down. The
   * engine's own setBuildMode is wrapped per instance (chained after the
   * triumphs layer's own wrapper), and the clear rides in the same JS
   * task as the tool click. */
  function hookInteraction() {
    safe(() => {
      const i = S.gameplay && S.gameplay.interaction;
      if (!i || !i.setBuildMode || i.__tcUiToolHooked) return;
      i.__tcUiToolHooked = true;
      const orig = i.setBuildMode.bind(i);
      i.setBuildMode = function (tool) {
        const r = orig(tool);
        try {
          if (this.mode && this.mode !== 'normal') {
            const gp = S.gameplay;
            if (gp && gp.selection) { gp.select(null); }
          }
        } catch (err) { /* the map must never know */ }
        return r;
      };
    });
  }

  /* ==================================================================== *
   * SECTION 3 — THE WILLING CARD (the build bar's story, on hover)
   * ==================================================================== */
  function hookPalette() {
    if (S.railHooked) return;
    S.railHooked = true;
    /* driven by the pointer itself, not by boundary events: wherever the
     * hand stands, whatever it stands on answers — and leaves when it
     * does. pointermove fires with every breath of the hand, so no
     * browser's notion of "over" can leave the card behind. */
    document.addEventListener('pointermove', onPaletteMove, { passive: true });
    document.addEventListener('pointerleave', () => { S.palBtn = null; hidePalette(); }, { passive: true });
  }

  function paletteButton(node) {
    /* a build-card or tool button in the engine's own build bar — the
     * ones that carry their story in their title */
    if (!node || node === document || !node.closest) return null;
    const bar = node.closest('[role="toolbar"][aria-label="Build menu"]');
    if (!bar) return null;
    const btn = node.closest('button');
    if (!btn || !bar.contains(btn)) return null;
    if (!btn.getAttribute('title')) return null;      // tabs carry no title
    return btn;
  }

  function onPaletteMove(ev) {
    if (!S.ready) return;
    const btn = safe(() => paletteButton(ev.target));
    if (btn === S.palBtn) {
      /* the hand came back before the grace ran out — keep the card */
      if (S.palGrace && btn) { clearTimeout(S.palGrace); S.palGrace = null; }
      return;
    }
    S.palBtn = btn;
    if (S.palTimer) clearTimeout(S.palTimer);
    if (btn) {
      if (S.palGrace) { clearTimeout(S.palGrace); S.palGrace = null; }
      S.palTimer = setTimeout(() => paintPalette(btn), PALETTE_DELAY_MS);
    } else {
      /* a breath of grace, so a hand moving up to read keeps the card */
      if (S.palGrace) clearTimeout(S.palGrace);
      S.palGrace = setTimeout(() => { S.palBtn = null; hidePalette(); }, 250);
    }
  }

  function paintPalette(btn) {
    safe(() => {
      const el = document.getElementById('tcu-palette');
      if (!el) return;
      const title = btn.getAttribute('title') || '';
      const label = safe(() => {
        /* building cards carry a truncating label span; tool buttons a
         * plain small one — either way, the button's own short name */
        let sp = btn.querySelector('span.truncate');
        if (!sp) for (const s of btn.querySelectorAll('span')) {
          if ((s.className || '').includes('text-[10px]') && (s.className || '').includes('font-semibold')) { sp = s; break; }
        }
        return sp ? sp.textContent : '';
      }) || '';
      const hotkey = safe(() => {
        const sp = btn.querySelector('span.absolute');
        return sp ? sp.textContent.trim() : '';
      }) || '';
      const locked = btn.getAttribute('aria-disabled') === 'true';
      const cost = safe(() => {
        for (const sp of btn.querySelectorAll('span')) {
          if ((sp.className || '').includes('font-mono') && !(sp.className || '').includes('absolute')) {
            return sp.cloneNode(true);
          }
        }
        return null;
      });

      el.innerHTML = '';
      const h = document.createElement('div');
      h.className = 'h';
      const t = document.createElement('span');
      t.className = 't';
      t.textContent = String(label || 'Work').toUpperCase();
      h.appendChild(t);
      if (locked) {
        const lk = document.createElement('span');
        lk.className = 'lock';
        lk.textContent = 'era-locked';
        h.appendChild(lk);
      } else if (hotkey) {
        const k = document.createElement('span');
        k.className = 'k';
        k.textContent = 'key ' + esc(hotkey);
        h.appendChild(k);
      }
      el.appendChild(h);

      const d = document.createElement('div');
      d.className = 'd';
      d.textContent = title;                            // text only, never parsed
      el.appendChild(d);

      if (cost) {
        const c = document.createElement('div');
        c.className = 'c';
        const cl = document.createElement('span');
        cl.className = 'cost';
        cl.appendChild(cost);
        c.appendChild(cl);
        el.appendChild(c);
      }
      el.style.display = '';

      /* the card stands directly above the bar, over the button it answers */
      const br = btn.getBoundingClientRect();
      const bar = btn.closest('[role="toolbar"][aria-label="Build menu"]');
      const bb = bar ? bar.getBoundingClientRect() : br;
      const w = el.offsetWidth || 300;
      let left = br.left + br.width / 2 - w / 2;
      left = clamp(left, 8, innerWidth - w - 8);
      const top = Math.max(8, bb.top - el.offsetHeight - 10);
      el.style.left = Math.round(left) + 'px';
      el.style.top = Math.round(top) + 'px';
    });
  }

  function hidePalette() {
    safe(() => {
      const el = document.getElementById('tcu-palette');
      if (el && el.style.display !== 'none') el.style.display = 'none';
    });
  }

  /* ==================================================================== *
   * SECTION 4 — THE CLEAR LANE (rail courtesy, body classes)
   * ==================================================================== */
  /* the engine's own tall rail panels, by their own labels */
  const RAIL_ASIDES = [
    'aside[aria-label="Jobs"]',
    'aside[aria-label="Yearly ledger"]',
    'aside[aria-label="Happiness breakdown"]',
    'aside[aria-label="World settings"]',
    'aside[aria-label="The war council"]',
    'aside[aria-label="Creative options"]',
  ];

  function tickRail() {
    safe(() => {
      if (!S.ready) return;
      let open = false;
      for (const sel of RAIL_ASIDES) {
        const el = document.querySelector(sel);
        if (el && el.offsetParent !== null) { open = true; break; }
      }
      const wasOpen = document.body.classList.contains('tc-engine-rail-open');
      document.body.classList.toggle('tc-engine-rail-open', open);
      if (open) { hidePalette(); }

      /* [v1.4.1] THE PATIENT RAIL — the banner measurement once ran on
       * every mutation batch (React re-renders the HUD 2.5 times a
       * second, so that meant constantly), and each read forced a
       * synchronous layout of the whole tree: on a weak machine those
       * forced reflows were the "freezes every now and then". The
       * banner only moves when the rail actually opens or closes, so
       * the ruler comes out only then — plus one slow heartbeat every
       * 10 s as the safety net, and whenever the window is resized. */
      const railChanged = open !== wasOpen;
      const nowMs = performance.now();
      const due = nowMs - (S.railMeasAt || 0) > 10000;
      if (railChanged || S.railForce || due) {
        S.railMeasAt = nowMs;
        S.railForce = false;
        const banner = document.querySelector('aside[aria-label="Kingdom status"]');
        if (banner) {
          const r = banner.getBoundingClientRect();
          if (r.height > 20 && r.bottom > 8) {
            const top = clamp(Math.round(r.bottom) + 4, 64, 104);
            if (top !== S.railTop) {
              S.railTop = top;
              document.body.style.setProperty('--tc-rail-top', top + 'px');
              /* the pulse's slot hangs from the same line — tell it the
               * ground moved (it re-measures once, on its next tick) */
              safe(() => { document.body.dataset.tcRailDirty = '1'; });
            }
          }
        }
      }
    });
  }

  /* the rail answers in the same breath the engine's panel opens — a
   * watcher on the body (debounced, for React re-renders often), with the
   * 400ms poll standing under it as the safety net */
  function watchRail() {
    if (S.railWatch) return;
    S.railWatch = true;
    let queued = false;
    let lastOpen = null;
    const mo = new MutationObserver(() => {
      if (queued || !S.ready) return;
      queued = true;
      setTimeout(() => {
        queued = false;
        /* only the rail's open/closed state (and a rare resize) can move
         * the banner — React's counter churn cannot, so it never forces
         * a measurement anymore */
        const open = document.body.classList.contains('tc-engine-rail-open');
        if (open !== lastOpen) { lastOpen = open; S.railForce = true; }
        tickRail();
      }, 60);
    });
    mo.observe(document.body, { childList: true, subtree: true });
    safe(() => window.addEventListener('resize', () => { S.railForce = true; tickRail(); }));
  }

  /* ==================================================================== *
   * SECTION 5 — DEBUG / TEST API + BOOT
   * ==================================================================== */
  window.__tcUi = {
    get version() { return VERSION; },
    get booted() { return S.ready; },
    get state() {
      return {
        palBtnLabel: S.palBtn ? (S.palBtn.getAttribute('title') || '').slice(0, 40) : null,
        railOpen: document.body.classList.contains('tc-engine-rail-open'),
      };
    },
    probe(id) {
      /* read a building's facts without the hand: window.__tcUi.probe(id) */
      if (!S.gameplay || !S.gameplay.buildingInfo) return null;
      return safe(() => S.gameplay.buildingInfo(id)) || null;
    },
    pick(x, y) {
      /* what stands under a screen point: window.__tcUi.pick(800, 450) */
      const i = S.gameplay && S.gameplay.interaction;
      if (!i || !i.pickBuildingId) return null;
      return safe(() => {
        i.updateNdc({ clientX: x, clientY: y });
        return i.pickBuildingId();
      });
    },
  };

  const boot = () => { try { ensurePatched(); } catch (err) { warn('boot', err); } };
  boot();
  setInterval(boot, POLL_MS);
  window.addEventListener('load', boot);

  log('The Answering Eye v' + VERSION + ' loaded — the answers arrive in the same breath as the questions');
})();
