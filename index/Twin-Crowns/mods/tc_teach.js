/* =========================================================================
 * TWIN CROWNS — THE GOOD COUNSEL  (tc_teach.js)  v1.1.0
 * =========================================================================
 *
 * The chronicle (the quest card at the top left) always KNEW what you
 * should do next — but it only ever told you in words. This layer gives
 * it a hand as well:
 *
 *   SHOW ME — a small gold button rides the chronicle card under the
 *     quest's hint. Press it and the game itself walks you to the work:
 *     the right tab of the build bar opens, the exact card glides to the
 *     centre of the strip and stands in a ring of gold; stock quests
 *     ring the stores at the top right; spirit quests ring the realm's
 *     pulse rail; growth quests ring the chronicle itself. The ring
 *     fades after a few breaths — a pointer, never a push.
 *
 * Everything rides the engine's own DOM (the chronicle aside, the build
 * toolbar, the stores, the needs rail); nothing inside _next/ is touched.
 * The button is re-seated every tick, so React's re-renders cannot
 * orphan it. Every action wraps in safe(): any failure leaves the game
 * exactly as the engine made it. Reachable for testing through
 * window.__tcTeach.
 * ========================================================================= */
(function () {
  'use strict';
  if (window.__tcTeach) return;                  // double-load guard

  const VERSION = '1.1.0';
  const POLL_MS = 400;
  const RING_MS = 4800;                          // how long a gold ring stands

  /* what each quest points at — tabs are the engine's own tab labels */
  const QUEST_MAP = {
    /* the chronicle's chain */
    'Lay the first timber':       { tab: 'industry', card: 'Woodcutter' },
    'Roofs over heads':           { tab: 'housing',  card: 'House' },
    'Keep the bread line full':   { stores: true },
    'Water for the quarter':      { tab: 'town',     card: 'Well' },
    'The first cart-track':       { tool: 'road' },
    'A working village':          { bar: true },
    'Ten good subjects':          { chronicle: true },
    'The Village era':            { chronicle: true },
    'Sawn, not split':            { tab: 'industry', card: 'Sawmill' },
    'Stone for the ages':         { tab: 'industry', card: 'Quarry' },
    'The steward\u2019s yard':    { tab: 'industry', card: 'Stockpile' },
    'The Township era':           { chronicle: true },
    'A merry town':               { rail: true },
    'A quiet house of prayer':    { tab: 'culture',  card: 'Chapel' },
    'Bread, not grain':           { tab: 'food',     card: 'Bakery' },
    'Twenty souls a-growing':     { chronicle: true },
    'Lofts of their own':         { tab: 'housing',  card: 'House' },
    'The paved realm':            { tool: 'road' },
    'A port of call':             { tab: 'industry', card: 'Trading Port' },
    'The Kingdom era':            { chronicle: true },
    'A crown of stone':           { tab: 'culture',  card: 'Church' },
    'Forty souls, one realm':     { chronicle: true },
    /* the standing bounties */
    'Timber in the yards':        { stores: true },
    'Stone in the sheds':         { stores: true },
    'The granary watch':          { stores: true },
    'The realm grows':            { chronicle: true },
    'New works rise':             { bar: true },
    'Good lanes underfoot':       { tool: 'road' },
  };

  const S = {
    lastAction: null,                            // for tests + curiosity
    ringTimers: [],                              // active ring timeouts
    ticks: 0,                                    // heartbeat (for tests)
  };

  function safe(fn) { try { return fn(); } catch (err) { return undefined; } }
  function log() { try { console.info('[tc-teach]', ...arguments); } catch (err) {} }

  /* ------------------------------------------------------------------ *
   * The gold of the chronicle — rings and pulses, our own stylesheet
   * ------------------------------------------------------------------ */
  const CSS = [
    '#tc-teach * { box-sizing: border-box; }',
    /* the SHOW ME button — the chronicle's own amber, its own serif */
    '#tct-show { display: inline-flex; align-items: center; gap: 4px;',
    '  margin: 0 0 6px; padding: 2px 8px; cursor: pointer;',
    '  font-family: Alegreya, "TC Naskh", Georgia, "Times New Roman", serif;',
    '  font-size: 9.5px; font-weight: 700; letter-spacing: .12em;',
    '  text-transform: uppercase; color: #fcd34d;',
    '  background: rgba(120, 53, 15, .18);',
    '  border: 1px solid rgba(251, 191, 36, .35); border-radius: 6px;',
    '  transition: background .15s ease, color .15s ease, border-color .15s ease; }',
    '#tct-show:hover { background: rgba(120, 53, 15, .38); color: #fde68a;',
    '  border-color: rgba(251, 191, 36, .6); }',
    /* the ring the game itself wears while it is being shown */
    '.tct-ring-gold { outline: 2px solid rgba(251, 191, 36, .95) !important;',
    '  outline-offset: 4px; border-radius: 8px;',
    '  animation: tctGold 1.6s ease-in-out infinite; }',
    '.tct-pulse-card { position: relative; }',
    '.tct-pulse-card::after { content: ""; position: absolute; inset: -4px;',
    '  border-radius: 10px; border: 2px solid rgba(251, 191, 36, .95);',
    '  pointer-events: none; animation: tctGold 1.2s ease-in-out infinite; }',
    '@keyframes tctGold {',
    '  0%, 100% { box-shadow: 0 0 10px rgba(251, 191, 36, .22); }',
    '  50% { box-shadow: 0 0 24px rgba(251, 191, 36, .55); } }',
  ].join('\n');

  function injectCss() {
    safe(() => {
      if (document.getElementById('tc-teach-css')) return;
      const st = document.createElement('style');
      st.id = 'tc-teach-css';
      st.textContent = CSS;
      document.head.appendChild(st);
    });
  }

  /* ------------------------------------------------------------------ *
   * Finding the engine's own pieces
   * ------------------------------------------------------------------ */
  function questAside() {
    return safe(() => document.querySelector(
      'aside[aria-label="The chronicle \u2014 quests and realm level"]'));
  }

  function buildBar() {
    return safe(() => document.querySelector(
      'div[role="toolbar"][aria-label="Build menu"]'));
  }

  function tabRow() {
    return safe(() => {
      const bar = buildBar();
      return bar ? bar.querySelector('div:nth-child(2)') : null;
    });
  }

  function cardStrip() {
    return safe(() => {
      const bar = buildBar();
      return bar ? bar.querySelector('div.overflow-x-auto') : null;
    });
  }

  function toolsRow() {
    return safe(() => {
      const bar = buildBar();
      return bar ? bar.querySelector('div:nth-child(1)') : null;
    });
  }

  /* which quest stands in the chronicle card right now? */
  function activeQuestTitle() {
    return safe(() => {
      const aside = questAside();
      if (!aside) return null;
      const t = aside.querySelector('span.text-\\[11px\\]');
      return t ? t.textContent.trim() : null;
    });
  }

  /* is the standing quest already claimable? then nothing left to show */
  function questClaimable() {
    return safe(() => {
      const aside = questAside();
      if (!aside) return false;
      const btn = [...aside.querySelectorAll('button')]
        .find(b => /Claim the reward|In progress/.test(b.textContent || ''));
      return !!(btn && !btn.disabled);
    });
  }

  /* ------------------------------------------------------------------ *
   * The rings — one gold moment at a time, always self-erasing
   * ------------------------------------------------------------------ */
  function clearRings() {
    safe(() => {
      for (const t of S.ringTimers) clearTimeout(t);
      S.ringTimers = [];
      document.querySelectorAll('.tct-ring-gold').forEach(el =>
        el.classList.remove('tct-ring-gold'));
      document.querySelectorAll('.tct-pulse-card').forEach(el =>
        el.classList.remove('tct-pulse-card'));
    });
  }

  function ringFor(el, ms) {
    if (!el) return false;
    el.classList.add('tct-ring-gold');
    S.ringTimers.push(setTimeout(() =>
      safe(() => el.classList.remove('tct-ring-gold')), ms || RING_MS));
    return true;
  }

  function pulseCardFor(el, ms) {
    if (!el) return false;
    el.classList.add('tct-pulse-card');
    S.ringTimers.push(setTimeout(() =>
      safe(() => el.classList.remove('tct-pulse-card')), ms || RING_MS));
    return true;
  }

  /* ------------------------------------------------------------------ *
   * SHOW ME — walk the player to the work
   * ------------------------------------------------------------------ */
  function clickTab(name) {
    return safe(() => {
      const row = tabRow();
      if (!row) return false;
      const want = String(name).trim().toUpperCase();
      const btn = [...row.querySelectorAll('button')].find(b =>
        (b.textContent || '').trim().toUpperCase().indexOf(want) >= 0);
      if (!btn) return false;
      btn.click();
      return true;
    }, false);
  }

  function findCard(label) {
    return safe(() => {
      const strip = cardStrip();
      if (!strip) return null;
      const want = String(label).trim().toLowerCase();
      return [...strip.querySelectorAll('button')].find(b =>
        (b.textContent || '').toLowerCase().indexOf(want) >= 0) || null;
    }, null);
  }

  function centerCard(card) {
    safe(() => {
      if (!card) return;
      const strip = cardStrip();
      if (!strip) return;
      /* plain arithmetic, no scrollIntoView: nothing above the strip
       * may ever scroll because we pointed at a card */
      const target = card.offsetLeft - (strip.clientWidth - card.offsetWidth) / 2;
      strip.scrollLeft = Math.max(0, target);
    });
  }

  function showQuest(title) {
    const map = QUEST_MAP[title];
    if (!map) return false;
    clearRings();
    let ok = false;

    if (map.tab && map.card) {
      ok = clickTab(map.tab);
      /* the strip re-renders its cards on the tab click — let React
       * take one breath before we reach for the card */
      setTimeout(() => safe(() => {
        const card = findCard(map.card);
        if (!card) return;
        centerCard(card);
        pulseCardFor(card);
        S.lastAction = 'card:' + map.card;
      }), 60);
      if (ok) S.lastAction = 'tab:' + map.tab;
    } else if (map.tool) {
      const row = toolsRow();
      const btn = row && [...row.querySelectorAll('button')].find(b =>
        (b.textContent || '').toLowerCase().indexOf('road') >= 0);
      ok = ringFor(btn);
      if (ok) S.lastAction = 'tool:road';
    } else if (map.stores) {
      ok = ringFor(document.querySelector('[aria-label="Kingdom resources"]'));
      if (ok) S.lastAction = 'stores';
    } else if (map.rail) {
      ok = ringFor(document.getElementById('tcn-panel'));
      if (ok) S.lastAction = 'rail';
    } else if (map.bar) {
      ok = ringFor(buildBar());
      if (ok) S.lastAction = 'bar';
    } else if (map.chronicle) {
      ok = ringFor(questAside());
      if (ok) S.lastAction = 'chronicle';
    }
    return ok;
  }

  /* ------------------------------------------------------------------ *
   * The button on the chronicle card
   * ------------------------------------------------------------------ */
  function ensureShowButton() {
    safe(() => {
      const aside = questAside();
      if (!aside) return;
      const title = activeQuestTitle();
      const known = title && QUEST_MAP[title];
      const claimable = questClaimable();
      const existing = aside.querySelector('#tct-show');

      if (!known || claimable) {
        if (existing) existing.remove();
        return;
      }
      if (existing) {
        /* [v1.1] the button once kept the PREVIOUS quest's title in its
         * click closure — a quest advancing inside the poll window left
         * SHOW ME walking the player to the old card, exactly when they
         * asked for help. It is rebuilt on any title change. */
        if (existing.__tcTitle === title) return;   // still seated, still true
        existing.remove();
      }

      /* seat it under the hint paragraph — the engine re-renders the
       * aside often; whatever it drops, the next tick re-seats */
      const hint = aside.querySelector('p');
      if (!hint || !hint.nextSibling) return;
      const b = document.createElement('button');
      b.type = 'button';
      b.id = 'tct-show';
      b.setAttribute('aria-label', 'Show me where ' + (title || 'this quest') + ' is done');
      b.title = 'Open the right tab and point out the very card for this quest';
      b.textContent = 'SHOW ME \u203a';
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        if (title) showQuest(title);
      });
      try { b.__tcTitle = title; } catch (err) {}
      hint.parentNode.insertBefore(b, hint.nextSibling);
    });
  }

  /* ------------------------------------------------------------------ *
   * Tick + boot
   * ------------------------------------------------------------------ */
  function tick() {
    S.ticks++;
    injectCss();
    ensureShowButton();
  }

  safe(() => { tick(); });
  safe(() => { setInterval(tick, POLL_MS); });

  /* ------------------------------------------------------------------ *
   * Debug / test API
   * ------------------------------------------------------------------ */
  window.__tcTeach = {
    get version() { return VERSION; },
    get lastAction() { return S.lastAction; },
    get ticks() { return S.ticks; },
    fire(title) { return showQuest(title); },
    rings() {
      return {
        gold: document.querySelectorAll('.tct-ring-gold').length,
        pulse: document.querySelectorAll('.tct-pulse-card').length,
      };
    },
    activeTitle() { return activeQuestTitle(); },
    clear() { clearRings(); return 'cleared'; },
  };

  log('the good counsel is seated (v' + VERSION + ')');
})();
