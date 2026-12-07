/* Twin Crowns — Kingdom Chronicle v1.0.1 */
(() => {
  'use strict';

  const DAY_SECONDS = 150; // The engine's simulation day.
  const HISTORY_DAYS = 120;
  const ENTRIES_PER_DAY = 80;
  const NEEDS = {
    food: ['Food', 'Build farms, orchards, or fishing huts.'],
    water: ['Clean water', 'Place a well near homes.'],
    comfort: ['More housing', 'Build homes or improve streets to make room for lofts.'],
    joy: ['Places to gather', 'Build a market or tavern near homes.'],
    faith: ['A place of worship', 'Build a chapel near homes.'],
    safety: ['Protection', 'Build barracks near homes.']
  };
  const GOOD = new Set(['household-formed', 'settler-arrived', 'era-reached', 'house-upgraded', 'level-up', 'happiness-high', 'lucky-find', 'quest']);
  const BAD = new Set(['settler-left', 'food-empty', 'food-warning', 'happiness-low', 'construction-stalled', 'housing-full']);
  const books = new WeakMap();
  const patched = new WeakSet();
  const attached = new WeakSet();
  const patchedMilitary = new WeakSet();
  const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });

  let launcher, dialog, realmName, kingdomsTab, warsTab, page, daySelect, stats, needs, entries;
  let activeSim, activeBook, sampledRealm, sampledDay, selectedDay = null, lastRender = '';

  const dayAt = time => Math.floor(Math.max(0, time) / DAY_SECONDS) + 1;
  const amount = value => Number.isFinite(value) ? Math.max(0, value) : 0;
  const reserves = sim => sim.kingdoms[0].resources;
  const freshDay = (day, partial) => ({
    day, partial, measured: false, produced: [0, 0], consumed: [0, 0], population: null, needs: {}, entries: []
  });

  function latest(book, day, partial = false) {
    const last = book.days.at(-1);
    if (last && last.day === day) return last;
    const record = freshDay(day, partial);
    book.days.push(record);
    if (book.days.length > HISTORY_DAYS) book.days.shift();
    return record;
  }

  function write(record, time, tone, message, repeatable = false) {
    if (repeatable) {
      const previous = record.entries.find(entry => entry.message === message);
      if (previous) {
        previous.count++;
        return;
      }
    }
    record.entries.push({ time, tone, message, count: 1 });
    if (record.entries.length > ENTRIES_PER_DAY) {
      const disposable = record.entries.findIndex(entry => entry.tone === 'neutral');
      if (disposable >= 0) record.entries.splice(disposable, 1);
    }
  }

  function recordEvent(record, event) {
    if (!event || event.kingdomId !== 0 || typeof event.message !== 'string') return;
    const { type, time } = event;
    let { message } = event;
    if (type === 'settler-left') {
      message = message.replace(/^(.+?) has abandoned (starving|miserable) .+$/, (_, name, reason) =>
        reason === 'starving' ? `${name} left the kingdom because food ran out.`
          : `${name} left the kingdom because morale was low.`);
    }
    if (type === 'event' && message.startsWith('Hard times:')) {
      message = message.replace(/ \(the pressure dial.*\)$/, '.');
    }
    const birth = /^(A child is born|.+ answers the crown.s call)/i.test(message) && /^(life|creative)$/.test(type);
    const death = /churchyard|passed away|died of/i.test(message);
    if (type === 'life' && !birth && !death && !/lean year/i.test(message)) return;
    if (type === 'rival-milestone' || type === 'creative' && !birth || type === 'harvest') return;
    let tone = 'neutral';
    if (GOOD.has(type) || birth || /souls join the realm|raid repelled|victory|won the duel|the realm breathes again/i.test(message)) tone = 'good';
    else if (BAD.has(type) || death || /^hard times:|lean year|starv|food shortages|crops? fail|destroyed|declares war|taken by|supplies collapse/i.test(message)) tone = 'bad';
    write(record, time, tone, message, BAD.has(type) && type !== 'settler-left');
  }

  function startBook(sim, restored = false) {
    const today = dayAt(sim.time);
    const first = sim.events?.find(event => event.kingdomId === 0 && event.time > 0);
    const firstDay = first ? dayAt(first.time) : today;
    const book = { version: 1, days: [] };
    for (let day = Math.max(firstDay, today - HISTORY_DAYS + 1); day <= today; day++) {
      latest(book, day, day < today || (restored && sim.time % DAY_SECONDS > 0));
    }
    for (const event of sim.events || []) {
      const record = book.days.find(day => day.day === dayAt(event.time));
      if (record) recordEvent(record, event);
    }
    books.set(sim, book);
    return book;
  }

  function wrap(prototype, name, handler) {
    const original = prototype[name];
    if (typeof original !== 'function') return;
    prototype[name] = function (...args) { return handler(this, original, args); };
  }

  function patch(sim) {
    const prototype = Object.getPrototypeOf(sim);
    if (patched.has(prototype)) return;
    patched.add(prototype);

    wrap(prototype, 'recordProduction', (sim, original, args) => {
      const result = original.apply(sim, args);
      const [kingdom, source, resource, quantity] = args;
      const book = books.get(sim);
      if (book && kingdom === 0 && source !== 'Merchant trade' && (resource === 'food' || resource === 'bread')) {
        latest(book, dayAt(sim.time)).produced[resource === 'food' ? 0 : 1] += amount(quantity);
      }
      return result;
    });
    // Civilian rations are deducted during the kingdom update. Market
    // purchases, construction inputs and court spending run elsewhere.
    wrap(prototype, 'updateKingdom', (sim, original, args) => {
      const book = args[0] === 0 && books.get(sim);
      if (!book) return original.apply(sim, args);
      const current = latest(book, dayAt(sim.time));
      const before = reserves(sim);
      const food = before.food;
      const bread = before.bread;
      const result = original.apply(sim, args);
      const after = reserves(sim);
      current.consumed[0] += amount(food - after.food);
      current.consumed[1] += amount(bread - after.bread);
      current.population = sim.kingdoms[0].citizens.length;
      current.measured = true;
      return result;
    });
    const military = sim.military && Object.getPrototypeOf(sim.military);
    if (military && !patchedMilitary.has(military)) {
      patchedMilitary.add(military);
      wrap(military, 'tickUpkeep', (host, original, args) => {
        const book = books.get(host.sim);
        if (!book) return original.apply(host, args);
        const { food, bread } = reserves(host.sim);
        const result = original.apply(host, args);
        const after = reserves(host.sim);
        const current = latest(book, dayAt(host.sim.time));
        current.consumed[0] += amount(food - after.food);
        current.consumed[1] += amount(bread - after.bread);
        return result;
      });
    }
    wrap(prototype, 'completeConstruction', (sim, original, args) => {
      const building = args[0];
      const wasComplete = building.state === 'complete';
      const result = original.apply(sim, args);
      const book = books.get(sim);
      if (book && building.kingdomId === 0 && !wasComplete && building.state === 'complete') {
        const name = building.type.replaceAll('_', ' ');
        write(latest(book, dayAt(sim.time)), sim.time, 'good', `Construction finished: ${name}.`, true);
      }
      return result;
    });
    wrap(prototype, 'restoreFrom', (sim, original, args) => {
      books.delete(sim);
      const restored = original.apply(sim, args);
      if (!restored) return restored;
      const savedBook = args[0]?.tcChronicle;
      if (savedBook?.version === 1 && Array.isArray(savedBook.days) && savedBook.days.length) {
        books.set(sim, { version: 1, days: savedBook.days.slice(-HISTORY_DAYS) });
      } else {
        startBook(sim, true);
      }
      return restored;
    });
  }

  function attach(sim) {
    if (attached.has(sim)) return;
    attached.add(sim);
    wrap(sim, 'addEvent', (sim, original, args) => {
      const before = sim.eventSeq;
      const result = original.apply(sim, args);
      const book = books.get(sim);
      if (book && args[0] === 0 && sim.eventSeq !== before) {
        recordEvent(latest(book, dayAt(sim.time)), sim.events.at(-1));
      }
      return result;
    });
    wrap(sim, 'serialize', (sim, original, args) => {
      const save = original.apply(sim, args);
      const book = books.get(sim);
      if (book) save.tcChronicle = JSON.parse(JSON.stringify(book));
      return save;
    });
  }

  function observeNeeds() {
    if (!activeSim || !activeBook) return;
    const realm = window.__tcNeeds?.latestRealm?.(activeSim);
    if (!realm?.counts) return;
    const day = dayAt(activeSim.time);
    if (realm === sampledRealm && day === sampledDay) return;
    sampledRealm = realm;
    sampledDay = day;
    const current = latest(activeBook, day);
    const previous = activeBook.days.at(-2);
    const currentNeeds = {};
    for (const [key, definition] of Object.entries(NEEDS)) {
      const count = amount(realm.counts[key]);
      const was = current.needs[key] ?? previous?.needs[key] ?? 0;
      currentNeeds[key] = count;
      if (!was && count) write(current, activeSim.time, 'bad', `Residents need ${definition[0].toLowerCase()}. ${definition[1]}`);
      if (was && !count) write(current, activeSim.time, 'good', `Residents’ need for ${definition[0].toLowerCase()} was met.`);
    }
    current.needs = currentNeeds;
    current.population = activeSim.kingdoms[0].citizens.length;
  }

  function node(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text) element.textContent = text;
    return element;
  }

  function render() {
    if (!dialog?.open || !activeBook || warsTab.getAttribute('aria-selected') === 'true') return;
    const now = dayAt(activeSim.time);
    const current = latest(activeBook, now);
    const record = activeBook.days.find(day => day.day === selectedDay) || current;
    if (record === current) selectedDay = null;
    const kingdom = activeSim.kingdoms[0];
    realmName.textContent = kingdom.name;
    const daySignature = `${now}:${activeBook.days[0].day}:${record.day}`;
    if (daySelect.dataset.days !== daySignature) {
      daySelect.dataset.days = daySignature;
      daySelect.replaceChildren(...activeBook.days.slice().reverse().map(({ day }) =>
        new Option(day === now ? `Day ${day} · Today` : `Day ${day}`, String(day), false, day === record.day)));
    }

    const showStock = record.day === now;
    const stock = kingdom.resources;
    const display = record.measured ? [record.produced, record.consumed].map(row =>
      row.map(quantity => format.format(quantity)).join(' · ')) : ['—', '—'];
    if (showStock) display.push([stock.food, stock.bread].map(quantity => format.format(amount(quantity))).join(' · '));
    else display.push(record.population ?? '—');
    const statsSignature = JSON.stringify([display, showStock, record.partial, record.measured]);
    if (stats.dataset.values !== statsSignature) {
      stats.dataset.values = statsSignature;
      const intro = node('p', 'tcc-note', record.partial
        ? 'Partial record. Totals reflect the part of the day recorded by this version.'
        : 'Food and bread are counted separately. Consumption covers civilian meals and army rations.');
      const cards = node('div', 'tcc-metrics');
      ['Produced', 'Consumed', showStock ? 'In storage' : 'Population'].forEach((label, index) => {
        const card = node('div', 'tcc-metric');
        card.append(node('span', '', label), node('strong', index === 0 ? 'tcc-good' : '', String(display[index])),
          node('small', '', index < 2 || showStock ? 'Food · Bread' : 'Civilians'));
        cards.append(card);
      });
      stats.replaceChildren(cards, intro);
    }

    const signature = JSON.stringify([record.day, record.needs, record.entries, showStock]);
    if (lastRender === signature) return;
    lastRender = signature;
    const wants = Object.entries(record.needs).filter(([, count]) => count > 0);
    const notice = node('ul', 'tcc-needs');
    for (const [key, count] of wants) {
      const definition = NEEDS[key];
      if (!definition) continue;
      const item = node('li');
      item.append(node('strong', 'tcc-bad', definition[0]), node('span', '',
        `${count} ${count === 1 ? 'household' : 'households'}. ${definition[1]}`));
      notice.append(item);
    }
    const needsLabel = Object.keys(record.needs).length ? 'No outstanding needs recorded.' : 'No household report for this day.';
    needs.replaceChildren(notice.children.length ? notice : node('p', 'tcc-note', needsLabel));

    const activity = node('ol', 'tcc-entries');
    for (const entry of record.entries.slice().reverse()) {
      const item = node('li', `tcc-${entry.tone}`);
      const dayParts = ['Morning', 'Afternoon', 'Evening', 'Night'];
      item.title = dayParts[Math.floor((entry.time % DAY_SECONDS) / (DAY_SECONDS / 4))] || '';
      const labels = { good: 'Good news', bad: 'Setback', neutral: 'Update' };
      const marker = node('span', 'tcc-mark', entry.tone === 'good' ? '+' : entry.tone === 'bad' ? '−' : '·');
      marker.setAttribute('aria-label', labels[entry.tone]);
      item.append(marker, node('span', '', entry.count > 1 ? `${entry.message} (×${entry.count})` : entry.message));
      activity.append(item);
    }
    entries.replaceChildren(activity.children.length ? activity : node('p', 'tcc-note', 'No major events recorded for this day.'));
  }

  function selectTab(tab) {
    const wars = tab === warsTab;
    for (const button of [kingdomsTab, warsTab]) {
      button.setAttribute('aria-selected', String(button === tab));
      button.tabIndex = button === tab ? 0 : -1;
    }
    page.hidden = wars;
    document.getElementById('tcc-wars-page').hidden = !wars;
    if (!wars) render();
  }

  function build() {
    dialog = node('dialog', 'tcc-book');
    dialog.id = 'tc-chronicle';
    dialog.setAttribute('aria-labelledby', 'tcc-title');
    dialog.innerHTML = `
      <header class="tcc-header">
        <div><p id="tcc-realm"></p><h2 id="tcc-title">Kingdom Chronicle</h2></div>
        <form method="dialog"><button class="tcc-close" aria-label="Close Chronicle" autofocus>×</button></form>
      </header>
      <div class="tcc-tabs" role="tablist" aria-label="Chronicle sections">
        <button id="tcc-kingdoms-tab" type="button" role="tab" aria-controls="tcc-kingdoms-page">Kingdoms</button>
        <button id="tcc-wars-tab" type="button" role="tab" aria-controls="tcc-wars-page">Wars</button>
      </div>
      <div id="tcc-kingdoms-page" class="tcc-page" role="tabpanel" aria-labelledby="tcc-kingdoms-tab">
        <div class="tcc-day"><h3>Daily provisions</h3><select id="tcc-day" aria-label="Chronicle day"></select></div>
        <div id="tcc-stats"></div>
        <div class="tcc-columns">
          <section><h3>Kingdom events</h3><div id="tcc-entries"></div></section>
          <section class="tcc-wants"><h3>What residents need</h3><div id="tcc-needs"></div></section>
        </div>
      </div>
      <div id="tcc-wars-page" class="tcc-page" role="tabpanel" aria-labelledby="tcc-wars-tab" hidden></div>`;
    document.body.append(dialog);
    [realmName, kingdomsTab, warsTab, page, daySelect, stats, needs, entries] =
      ['realm', 'kingdoms-tab', 'wars-tab', 'kingdoms-page', 'day', 'stats', 'needs', 'entries']
        .map(id => document.getElementById(`tcc-${id}`));
    kingdomsTab.addEventListener('click', () => selectTab(kingdomsTab));
    warsTab.addEventListener('click', () => selectTab(warsTab));
    dialog.querySelector('[role="tablist"]').addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
      event.preventDefault();
      const tab = event.key === 'Home' ? kingdomsTab : event.key === 'End' ? warsTab
        : event.target === warsTab ? kingdomsTab : warsTab;
      selectTab(tab);
      tab.focus();
    });
    daySelect.addEventListener('change', () => {
      const day = Number(daySelect.value);
      selectedDay = day === dayAt(activeSim.time) ? null : day;
      render();
    });
    dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => {
      launcher?.setAttribute('aria-expanded', 'false');
      if (launcher?.getClientRects().length) launcher.focus();
    });
  }

  function refresh() {
    const engine = window.__engine;
    const sim = engine?.getGameplay()?.sim;
    if (sim) patch(sim);
    const inWorld = !!(sim && engine.matchBegun && !document.querySelector('#tc-ol-hubwrap, nav[aria-label="Main menu"]') &&
      document.querySelector('[role="toolbar"][aria-label="Build menu"]'));
    if (!inWorld) {
      activeSim = activeBook = null;
      if (dialog?.open) dialog.close();
      return;
    }
    attach(sim);
    const book = books.get(sim) || startBook(sim);
    if (activeSim !== sim || activeBook !== book) {
      if (dialog?.open) dialog.close();
      lastRender = '';
      sampledRealm = null;
      selectedDay = null;
      activeSim = sim;
      activeBook = book;
    }
    const watch = document.body.classList.contains('tc-watch');
    if (watch && dialog?.open) dialog.close();
  }

  window.__tcChronicle = {
    mount(button) {
      launcher = button;
      button.setAttribute('aria-haspopup', 'dialog');
      button.setAttribute('aria-expanded', 'false');
      button.addEventListener('click', () => {
        refresh();
        if (!activeSim) return;
        if (!dialog) build();
        if (dialog.open) return;
        observeNeeds();
        selectedDay = null;
        selectTab(kingdomsTab);
        dialog.showModal();
        button.setAttribute('aria-expanded', 'true');
        render();
      });
    },
    isOpen: () => !!dialog?.open,
    close: () => { if (dialog?.open) dialog.close(); },
    refresh
  };
  window.addEventListener('tc-lobby', refresh);
  setInterval(() => {
    refresh();
    if (!activeSim) return;
    observeNeeds();
    render();
  }, 600);
  refresh();
})();
