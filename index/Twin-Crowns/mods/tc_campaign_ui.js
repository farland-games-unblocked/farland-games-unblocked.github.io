/* The campaign tracker and council chamber. Nothing opens until the ruler asks for it. */
(() => {
  'use strict';

  const campaign = window.__tcCampaign;
  let tracker, objectiveButton, objectiveTitle, objectiveLine, campaignStage, dispatchButton;
  let dialog, journey, council, journeyTab, councilTab, day;
  let currentSim, openedSim, current;
  let journeyKey = '', councilKey = '';
  let journeyFields = {}, councilFields = {};

  function node(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text != null) element.textContent = text;
    return element;
  }

  function button(text, className, onClick) {
    const element = node('button', className, text);
    element.type = 'button';
    element.addEventListener('click', onClick);
    return element;
  }

  function label(el, text) {
    if (el && el.textContent !== text) el.textContent = text;
  }

  function duration(seconds) {
    const left = Math.max(0, Math.ceil(seconds));
    const minutes = Math.floor(left / 60);
    const rest = left % 60;
    return minutes ? `${minutes}m ${String(rest).padStart(2, '0')}s` : `${rest}s`;
  }

  function stageOf(chapter) {
    if (chapter === 'founding') return 'Chapter I';
    if (chapter === 'charter') return 'Charter choice';
    if (chapter === 'growth') return 'Chapter II';
    if (chapter === 'crown') return 'Chapter III';
    return 'Crowned';
  }

  function buildTracker() {
    tracker = node('aside', 'tcca-tracker');
    tracker.id = 'tc-campaign-tracker';
    tracker.setAttribute('aria-label', 'Campaign objective');
    objectiveButton = button('', 'tcca-objective-button', () => open('journey'));
    objectiveButton.setAttribute('aria-haspopup', 'dialog');
    objectiveButton.setAttribute('aria-label', 'Open Crown & Charter campaign');
    const eyebrow = node('span', 'tcca-eyebrow', 'Crown & Charter');
    campaignStage = node('span', 'tcca-stage');
    objectiveTitle = node('strong', 'tcca-title');
    objectiveLine = node('span', 'tcca-next');
    const firstRow = node('span', 'tcca-tracker-head');
    firstRow.append(eyebrow, campaignStage);
    objectiveButton.append(firstRow, objectiveTitle, objectiveLine);
    dispatchButton = button('', 'tcca-dispatch-button', () => open('dispatch'));
    dispatchButton.setAttribute('aria-haspopup', 'dialog');
    tracker.append(objectiveButton, dispatchButton);
    document.body.append(tracker);
  }

  function buildDialog() {
    dialog = node('dialog', 'tcca-dialog');
    dialog.id = 'tc-campaign';
    dialog.setAttribute('aria-labelledby', 'tcca-heading');
    dialog.innerHTML = `
      <header class="tcca-header">
        <div><p data-part="day"></p><h2 id="tcca-heading">Crown &amp; Charter</h2></div>
        <form method="dialog"><button type="submit" aria-label="Close campaign" autofocus>×</button></form>
      </header>
      <nav class="tcca-tabs" aria-label="Campaign pages">
        <button type="button" data-part="journey-tab" aria-controls="tcca-journey">Campaign</button>
        <button type="button" data-part="council-tab" aria-controls="tcca-council">Council dispatches</button>
      </nav>
      <div class="tcca-scroll">
        <div id="tcca-journey"></div>
        <div id="tcca-council" hidden></div>
      </div>`;
    journey = dialog.querySelector('#tcca-journey');
    council = dialog.querySelector('#tcca-council');
    journeyTab = dialog.querySelector('[data-part=journey-tab]');
    councilTab = dialog.querySelector('[data-part=council-tab]');
    day = dialog.querySelector('[data-part=day]');
    journeyTab.addEventListener('click', () => select('journey'));
    councilTab.addEventListener('click', () => select('dispatch'));
    dialog.addEventListener('close', () => { openedSim = null; });
    document.body.append(dialog);
  }

  function select(page) {
    const dispatch = page === 'dispatch';
    journey.hidden = dispatch;
    council.hidden = !dispatch;
    journeyTab.setAttribute('aria-pressed', String(!dispatch));
    councilTab.setAttribute('aria-pressed', String(dispatch));
    if (dialog.open) paintDialog();
  }

  function open(page) {
    refresh();
    if (!current) return;
    if (!dialog) buildDialog();
    openedSim = currentSim;
    journeyKey = councilKey = '';
    select(page);
    paintDialog();
    if (!dialog.open) dialog.showModal();
  }

  function close() {
    if (dialog?.open) dialog.close();
  }

  function guide(tab) {
    if (!tab) return;
    const tabs = document.querySelectorAll('#tch-bench .tch-tab');
    const button = Array.from(tabs).find(el => el.getAttribute('aria-label') === tab);
    if (button) {
      close();
      if (button.getAttribute('aria-pressed') !== 'true') button.click();
    }
  }

  function dealOption(deal, choose) {
    const control = button('', 'tcca-deal', choose);
    control.append(
      node('strong', '', deal.title),
      node('span', 'tcca-cost', `Send ${campaign.formatGoods(deal.cost)}`),
      node('span', 'tcca-benefit', `Receive ${campaign.formatGoods(deal.goods)}`)
    );
    return control;
  }

  function makeJourney(scene, key) {
    journeyKey = key;
    journeyFields = {};
    const heading = node('div', 'tcca-panel-title');
    heading.append(node('span', 'tcca-eyebrow', scene.route ? campaign.charters[scene.route].name : stageOf(scene.chapter)),
      node('h3', '', scene.plan.title), node('p', '', scene.plan.short));
    const body = node('div', 'tcca-journey-body');
    journey.replaceChildren(heading, body);
    const milestone = node('p', 'tcca-milestone');
    journey.append(milestone);
    journeyFields.milestone = milestone;
    if (scene.chapter === 'charter') {
      const grid = node('div', 'tcca-choice-grid');
      for (const [id, charter] of Object.entries(campaign.charters)) {
        const card = node('section', `tcca-charter tcca-charter-${id}`);
        const icon = node('span', 'tcca-crest', id === 'harbor' ? '⚓' : '✦');
        icon.setAttribute('aria-hidden', 'true');
        card.append(icon, node('h4', '', charter.name), node('p', '', charter.description),
          node('p', 'tcca-benefit', `Patronage · ${campaign.formatGoods(charter.patronage)}`),
          button(`Sign the ${charter.name}`, 'tcca-primary', () => {
            if (campaign.choose(currentSim, id)) refresh();
          }));
        grid.append(card);
      }
      body.append(grid);
      return;
    }
    if (scene.chapter === 'complete') {
      const victory = node('section', 'tcca-victory');
      victory.append(node('p', '', `Charter fulfilled on day ${Math.floor(scene.completedAt / 150) + 1}.`),
        button('See council dispatches', 'tcca-primary', () => select('dispatch')));
      body.append(victory);
      return;
    }
    const columns = node('div', 'tcca-objectives');
    const list = node('ol', 'tcca-goals');
    journeyFields.rows = scene.plan.rows.map(row => {
      const item = node('li', 'tcca-goal');
      const marker = node('span', 'tcca-mark');
      marker.setAttribute('aria-hidden', 'true');
      const amount = node('span', 'tcca-value');
      item.append(marker, node('span', 'tcca-objective', row.label), amount);
      list.append(item);
      return { item, marker, amount };
    });
    columns.append(list);

    const next = node('section', 'tcca-action');
    const tip = node('p', '');
    const show = button('', 'tcca-primary', () => guide(journeyFields.nextTab));
    const survey = button('Survey a quay site', 'tcca-secondary', () => {
      const site = campaign.surveyHarbor(currentSim);
      if (!site) {
        label(journeyFields.surveyResult, 'The survey found no clear approach. Extend a road toward the coast and try again.');
        return;
      }
      const engine = window.__engine;
      engine.getCamera().focus({
        targetX: site.x, targetZ: site.z, distance: 92, pitch: .64,
        yaw: Math.PI + site.rotation * Math.PI / 4
      });
      if (site.roads.length) {
        const length = site.roads.length;
        engine.getGameplay().callbacks.onToast?.(`Quay site ahead · extend your roads toward the shoreline (about ${length} tiles).`);
      } else engine.getGameplay().callbacks.onToast?.('Quay site in view. Rotate the berth toward open water.');
      close();
    });
    const surveyResult = node('p', 'tcca-survey-result');
    next.append(node('h4', '', 'Next move'), tip, show, survey, surveyResult);
    if (scene.plan.reward) {
      next.append(node('p', 'tcca-reward', `Chapter reward · ${campaign.formatGoods(scene.plan.reward)}`));
    }
    columns.append(next);
    body.append(columns);
    journeyFields.tip = tip;
    journeyFields.show = show;
    journeyFields.survey = survey;
    journeyFields.surveyResult = surveyResult;

    if (scene.chapter === 'crown') {
      const container = node('div', 'tcca-hold');
      const progress = node('progress', '');
      progress.max = scene.holdTarget;
      progress.setAttribute('aria-label', 'Time holding the charter conditions');
      const text = node('span', '');
      container.append(progress, text);
      body.append(container);
      journeyFields.progress = progress;
      journeyFields.hold = text;
    }

    if (scene.cargoAvailable) {
      const section = node('section', 'tcca-cargo');
      section.append(node('h4', '', 'Send your first charter cargo'));
      const cargo = node('div', 'tcca-choice-grid');
      const controls = campaign.cargoDeals.map((deal, index) => {
        const control = dealOption(deal, () => {
          if (campaign.sendCargo(currentSim, index)) refresh();
        });
        cargo.append(control);
        return control;
      });
      section.append(cargo);
      body.append(section);
      journeyFields.cargo = controls;
    } else if (scene.voyage) {
      const travel = node('p', 'tcca-travel');
      body.append(travel);
      journeyFields.voyage = travel;
    }
  }

  function paintJourney(scene) {
    const key = [scene.chapter, scene.route, scene.cargoAvailable, !!scene.voyage, ...scene.plan.rows.map(row => row.label)].join('|');
    if (journeyKey !== key) makeJourney(scene, key);
    label(journeyFields.milestone, scene.lastMilestone);
    if (!journeyFields.rows) return;
    scene.plan.rows.forEach((row, index) => {
      const tr = journeyFields.rows[index];
      tr.item.classList.toggle('tcca-done', row.done);
      label(tr.marker, row.done ? '✓' : '○');
      label(tr.amount, `${row.value} / ${row.target}`);
    });
    const next = scene.plan.rows.find(row => !row.done);
    label(journeyFields.tip, next?.tip || 'Conditions met. Keep your reserves and works in good order.');
    journeyFields.nextTab = next?.tab;
    journeyFields.show.hidden = !next?.tab || !document.documentElement.classList.contains('tch-on');
    label(journeyFields.show, next?.tab ? `Show ${next.tab}` : '');
    journeyFields.survey.hidden = !next?.survey;
    if (!next?.survey) label(journeyFields.surveyResult, '');
    if (journeyFields.progress) {
      journeyFields.progress.value = scene.hold;
      label(journeyFields.hold, `${scene.hold} / ${scene.holdTarget} seconds steady`);
    }
    journeyFields.cargo?.forEach((control, index) => {
      control.disabled = !campaign.canPay(currentSim, campaign.cargoDeals[index].cost);
    });
    if (journeyFields.voyage) {
      const left = scene.voyage.arrives - currentSim.time;
      label(journeyFields.voyage, left > 0 ? `Charter cargo underway · ${duration(left)}` : 'The ship has returned. Make room for its payment.');
    }
  }

  function makeCouncil(scene, key) {
    councilKey = key;
    councilFields = {};
    const heading = node('div', 'tcca-panel-title');
    const title = node('h3', '');
    const note = node('p', '');
    const clock = node('span', 'tcca-eyebrow');
    heading.append(clock, title, note);
    council.replaceChildren(heading);
    Object.assign(councilFields, { title, note, clock });
    if (!scene.offer) return;
    const { id } = scene.offer;
    const dispatch = campaign.dispatches[id];
    const grid = node('div', 'tcca-choice-grid');
    councilFields.controls = dispatch.offers.map((offer, index) => {
      const control = dealOption(offer, () => {
        if (campaign.answer(currentSim, id, index)) refresh();
      });
      grid.append(control);
      return control;
    });
    council.append(grid, button('Pass on this dispatch', 'tcca-secondary', () => {
      if (campaign.answer(currentSim, id, -1)) refresh();
    }));
  }

  function paintCouncil(scene) {
    const key = scene.offer?.id || (scene.shipment ? 'shipment' : 'quiet');
    if (key !== councilKey) makeCouncil(scene, key);
    const { title, note, clock, controls } = councilFields;
    if (scene.offer) {
      const dispatch = campaign.dispatches[scene.offer.id];
      label(title, dispatch.title);
      label(note, dispatch.note);
      label(clock, `Answer within ${duration(scene.offer.until - currentSim.time)} of kingdom time`);
      controls.forEach((control, index) => {
        control.disabled = !campaign.canPay(currentSim, dispatch.offers[index].cost);
      });
    } else if (scene.shipment) {
      const left = scene.shipment.arrives - currentSim.time;
      label(title, scene.shipment.title);
      label(clock, left > 0 ? `Shipment arrives in ${duration(left)}` : 'Shipment at the gate');
      label(note, `${left > 0 ? 'On its way' : 'Make room in your stores'} · ${campaign.formatGoods(scene.shipment.goods)}.`);
    } else {
      label(title, 'The roads are quiet');
      const count = scene.shipmentsReceived;
      label(clock, `${count} ${count === 1 ? 'dispatch' : 'dispatches'} delivered`);
      label(note, `Expect another offer in about ${duration(scene.nextDispatch - currentSim.time)} of kingdom time.`);
    }
  }

  function paintDialog() {
    if (!current) return;
    const realm = currentSim.kingdoms[0].name;
    label(day, `${realm} · Day ${Math.floor(currentSim.time / 150) + 1}`);
    councilTab.classList.toggle('tcca-letter-waiting', !!current.offer);
    if (!journey.hidden) paintJourney(current);
    if (!council.hidden) paintCouncil(current);
  }

  function refresh() {
    const root = document.documentElement;
    const inWorld = root.classList.contains('tch-world');
    const showTracker = inWorld && !document.body.classList.contains('tc-watch');
    const sim = showTracker ? window.__engine?.getGameplay()?.sim : null;
    current = campaign.get(sim);
    if (!current) {
      if (tracker) tracker.hidden = true;
      close();
      currentSim = null;
      return;
    }
    if (openedSim && openedSim !== sim) close();
    currentSim = sim;
    if (!tracker) buildTracker();
    tracker.hidden = false;
    objectiveButton.hidden = document.getElementById('tc-tutorial-card')?.hidden === false;
    label(campaignStage, stageOf(current.chapter));
    label(objectiveTitle, current.plan.title);
    const goal = current.plan.rows.find(row => !row.done);
    const line = goal ? `${goal.label} · ${goal.value}/${goal.target}` :
      current.chapter === 'crown' ? `Keep the realm steady · ${current.hold}/${current.holdTarget}s` :
      current.chapter === 'charter' ? 'Harbor or Hearth' : 'Charter fulfilled';
    label(objectiveLine, line);
    dispatchButton.hidden = objectiveButton.hidden || (!current.offer && !current.shipment);
    if (!dispatchButton.hidden) {
      if (current.offer) {
        dispatchButton.setAttribute('aria-label', `Council dispatch · ${campaign.dispatches[current.offer.id].title}`);
      } else {
        dispatchButton.removeAttribute('aria-label');
      }
      label(dispatchButton, current.offer ? `${campaign.dispatches[current.offer.id].title} · ${duration(current.offer.until - sim.time)}` :
        current.shipment.arrives <= sim.time ? 'Shipment at the gate' : `Shipment · ${duration(current.shipment.arrives - sim.time)}`);
    }
    if (dialog?.open) paintDialog();
  }

  window.__tcCampaignUI = {
    refresh, isOpen: () => !!dialog?.open, close,
    position(y) {
      if (!tracker || tracker.hidden) return;
      const top = Math.round(y) + 'px';
      if (tracker.style.getPropertyValue('--campaign-top') !== top) tracker.style.setProperty('--campaign-top', top);
    }
  };
})();
