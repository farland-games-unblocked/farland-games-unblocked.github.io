/* Opt-in lessons. Objectives read real game state and each lesson can be closed at any time. */
(() => {
  'use strict';

  function building(gp, type, produced) {
    const sim = gp.sim;
    let pending = null;
    let completed = null;
    for (const id of sim.kingdoms[0].buildings) {
      const place = sim.buildings.get(id);
      if (place?.type !== type) continue;
      if (place.state === 'complete') {
        if (!produced || place.production[produced] > 0) return place;
        if (!completed || place.workers.length > completed.workers.length) completed = place;
      } else {
        pending = place;
      }
    }
    return completed || pending;
  }

  function suppliesDelivered(gp, type, resource, activity) {
    const place = building(gp, type, resource);
    if (!place) return ['Place the building to begin.'];
    if (place.state !== 'complete') return ['Your builders are bringing it to life.'];
    if (place.production[resource] > 0) return [`First ${resource} delivery received.`, true];
    return [place.workers.length ? activity : 'It needs an available worker. Check Jobs in the top bar.'];
  }

  const lessons = {
    harvest: {
      name: 'First Harvest',
      description: 'Give a new village a roof, a road, and a working food supply.',
      finish: 'There’s a roof for the next settler and food on the way from your own fields.',
      steps: [
        {
          title: 'A roof for the next arrival',
          text: 'Open Housing, choose House, and place it on clear ground near your keep. A green outline means the site is ready.',
          hint: 'Housing',
          check(gp) {
            const house = building(gp, 'house');
            return house?.state === 'complete' ? ['A new home is ready.', true] :
              [house ? 'House placed. Try 4× speed while the builders finish.' : 'Place a House.'];
          }
        },
        {
          title: 'From field to table',
          text: 'Choose Farm under Food. Look for fertile grass and keep its walk to the keep short. Run time until you see the first delivery.',
          hint: 'Food',
          check(gp) { return suppliesDelivered(gp, 'farm', 'food', 'The farmer is on the job. Try 4× speed while the crops grow.'); }
        },
        {
          title: 'A lane worth walking',
          text: 'Choose the road tool and drag from open ground between your buildings. People move faster on roads, so your next harvest reaches the stores sooner.',
          hint: 'Road',
          check(gp) {
            const count = gp.sim.kingdoms[0].roadCells.size;
            return count > 0 ? [`${count} road ${count === 1 ? 'tile' : 'tiles'} built.`, true] : ['Start the road on clear ground.'];
          }
        },
        {
          title: 'Write it into history',
          text: 'Open the Kingdom Chronicle and read today’s food totals. The provision ledger tracks what your kingdom makes and what its people eat.',
          hint: 'Chronicle',
          check() { return window.__tcChronicle?.isOpen() ? ['Your kingdom’s story is on the page.', true] : ['Open the Chronicle in the top bar.']; }
        }
      ]
    },
    village: {
      name: 'A Day in the Village',
      description: 'Meet one villager and see what they get up to beyond the workday.',
      finish: 'You’ve seen the settlement through one person’s day. Their journal keeps growing as the kingdom does.',
      steps: [
        {
          title: 'Meet a villager',
          text: 'Put away any build tool with Esc, then zoom in near the keep and click a villager. Their card shows where they live and what they’re doing.',
          check(gp) {
            const person = selected(gp);
            return person ? [`You’ve met ${person.name}.`, true] : ['Select one of your villagers in the world.'];
          }
        },
        {
          title: 'Walk alongside them',
          text: 'Press Follow villager on their card. The camera will travel with them. You can still zoom or turn while following.',
          check(gp, progress) {
            const person = selected(gp);
            if (person && window.__tcVillagers?.followedId() === person.id) {
              progress.person = person.id;
              progress.since = gp.sim.time;
              return [`Following ${person.name}.`, true];
            }
            return ['Choose Follow villager.'];
          }
        },
        {
          title: 'See a moment from their day',
          text: 'Read the villager’s journal after they eat, visit a neighbor, or wake from sleep. Try 4× or 8× speed to see more of the day.',
          check(gp, progress) {
            const original = gp.sim.citizens.get(progress.person);
            const person = selected(gp);
            if (!person || (original && person !== original)) return ['Select the villager you followed.'];
            const event = person.tcLife?.history.find(entry => entry.time >= progress.since &&
              /^(Ate |Stopped for a meal|Missed a meal|Woke up|Spent time with)/.test(entry.text));
            return event ? [event.text, true] : [`Watch ${person.name}. Meals normally come before noon and after dusk.`];
          }
        }
      ]
    },
    timber: {
      name: 'Timber Run',
      description: 'Put a woodcutter to work and trace the first load of logs back to the stores.',
      finish: 'The first logs are in. You can use them to grow the village or process them into planks as the kingdom advances.',
      steps: [
        {
          title: 'Find the treeline',
          text: 'Open Industry and place a Woodcutter close to standing trees. Leave an open route to the keep so the worker can bring logs home.',
          hint: 'Industry',
          check(gp) {
            const hut = building(gp, 'woodcutter');
            return hut?.state === 'complete' ? ['The woodcutter’s hut is ready.', true] :
              [hut ? 'Woodcutter placed. Try 4× speed while the builders finish.' : 'Place a Woodcutter.'];
          }
        },
        {
          title: 'Where did the wood go?',
          text: 'Click the hut to see its workers and output. A felled tree only adds wood to your stores after someone carries the logs back.',
          check(gp) { return suppliesDelivered(gp, 'woodcutter', 'wood', 'Follow the worker or use 4× speed until the logs arrive.'); }
        }
      ]
    }
  };

  function selected(gp) {
    const selection = gp.getSelection();
    const person = selection?.kind === 'citizen' ? gp.sim.citizens.get(selection.id) : null;
    return person?.kingdomId === 0 ? person : null;
  }

  const worlds = new WeakMap();
  let pending;
  let chooser;
  let chooserMode;
  let card;
  let titleStart;
  let titleControls;
  let current;
  let game;
  let lastPaint = '';
  const fields = {};
  const worldActive = () => document.documentElement.classList.contains('tch-world');

  function ensureChooser() {
    if (chooser) return;
    chooser = document.createElement('dialog');
    chooser.id = 'tc-tutorials';
    chooser.setAttribute('aria-labelledby', 'tc-tutorials-title');
    chooser.innerHTML = `
      <header><h2 id="tc-tutorials-title">Tutorials</h2><button type="button" data-close aria-label="Close tutorials">×</button></header>
      <p data-title-guide>Pick a lesson to play it in a new kingdom.</p>
      <div class="tc-lesson-list"></div>
      <footer><button type="button" data-controls>Controls and basics</button></footer>`;
    for (const [key, lesson] of Object.entries(lessons)) {
      const option = document.createElement('button');
      option.type = 'button';
      option.dataset.lesson = key;
      const title = document.createElement('strong');
      title.textContent = lesson.name;
      const description = document.createElement('span');
      description.textContent = lesson.description;
      option.append(title, description);
      chooser.querySelector('.tc-lesson-list').append(option);
      option.addEventListener('click', () => {
        const fromTitle = chooserMode === 'title';
        chooser.close();
        if (!fromTitle) return startLesson(key);
        pending = { key, sawSetup: false };
        titleStart?.();
      });
    }
    chooser.querySelector('[data-close]').addEventListener('click', () => chooser.close());
    chooser.querySelector('[data-controls]').addEventListener('click', () => {
      chooser.close();
      titleControls?.();
    });
    document.body.append(chooser);
  }

  function choose(mode) {
    ensureChooser();
    chooserMode = mode;
    chooser.querySelector('[data-controls]').hidden = mode !== 'title';
    chooser.querySelector('[data-title-guide]').hidden = mode !== 'title';
    if (!chooser.open) chooser.showModal();
  }

  function fromTitle(begin, controls) {
    titleStart = begin;
    titleControls = controls;
    choose('title');
  }

  function ensureCard() {
    if (card) return;
    card = document.createElement('aside');
    card.id = 'tc-tutorial-card';
    card.setAttribute('aria-label', 'Tutorial lesson');
    card.hidden = true;
    card.innerHTML = `
      <header><div><span data-field="count"></span><h2 data-field="lesson"></h2></div>
        <button type="button" data-field="close" aria-label="Close lesson">×</button></header>
      <progress data-field="bar" aria-label="Lesson progress"></progress>
      <h3 data-field="step"></h3><p data-field="text"></p>
      <p data-field="check" role="status"></p>
      <footer><button type="button" data-field="hint"></button><button type="button" data-field="next">Next step</button>
        <button type="button" data-field="lessons">Lessons</button></footer>`;
    for (const el of card.querySelectorAll('[data-field]')) fields[el.dataset.field] = el;
    fields.close.addEventListener('click', closeLesson);
    fields.lessons.addEventListener('click', () => choose('world'));
    fields.hint.addEventListener('click', help);
    fields.next.addEventListener('click', () => {
      if (current.index >= lessons[current.key].steps.length) return closeLesson();
      if (!current.checked) return;
      current.index++;
      current.checked = false;
      current.result = null;
      lastPaint = '';
      refresh();
    });
    document.body.append(card);
  }

  function startLesson(key) {
    game = window.__engine?.getGameplay();
    if (!game || !worldActive()) return;
    let progress = worlds.get(game.sim);
    if (!progress) worlds.set(game.sim, progress = {});
    current = progress[key];
    if (!current || current.index >= lessons[key].steps.length) {
      current = progress[key] = { key, index: 0, checked: false };
    }
    ensureCard();
    lastPaint = '';
    refresh();
  }

  function closeLesson() {
    current = null;
    if (card) card.hidden = true;
  }

  function help() {
    const hint = current && lessons[current.key].steps[current.index]?.hint;
    if (hint === 'Chronicle') {
      document.getElementById('tch-book')?.click();
      return;
    }
    if (hint === 'Road') {
      const road = document.querySelector('#tch-bench button[data-tch="tool0"]');
      if (road && !road.classList.contains('is-on')) road.click();
      return;
    }
    const tab = Array.from(document.querySelectorAll('#tch-bench .tch-tab'))
      .find(button => button.getAttribute('aria-label') === hint);
    const shelf = document.querySelector('#tch-bench .tch-shelf');
    if (tab && (tab.getAttribute('aria-pressed') !== 'true' || shelf?.hidden)) tab.click();
  }

  function refresh() {
    if (!current && !pending) return;
    if (!worldActive()) {
      closeLesson();
      if (pending) {
        if (document.querySelector('[aria-label="Name your ruler"], [aria-label="Match setup"]')) pending.sawSetup = true;
        if (pending.sawSetup && document.querySelector('nav[aria-label="Main menu"]')) pending = null;
      }
      return;
    }
    if (pending) {
      const { key } = pending;
      pending = null;
      return startLesson(key);
    }
    if (!current) return;
    if (game !== window.__engine?.getGameplay()) return closeLesson();
    if (document.body.classList.contains('tc-watch')) {
      card.hidden = true;
      return;
    }
    const { key, index } = current;
    const lesson = lessons[key];
    const step = lesson.steps[index];
    if (step && !current.checked) {
      const [status, passed] = step.check(game, current);
      current.checked = !!passed;
      current.result = status;
    }
    const checkText = current.result || '';
    const renderKey = [key, index, checkText, current.checked].join('|');
    card.hidden = false;
    if (lastPaint === renderKey) return;
    lastPaint = renderKey;
    fields.count.textContent = step ? `Step ${index + 1} of ${lesson.steps.length}` : 'Lesson complete';
    fields.lesson.textContent = lesson.name;
    fields.bar.max = lesson.steps.length;
    fields.bar.value = index + Number(current.checked);
    fields.step.textContent = step?.title || 'Well done';
    fields.text.textContent = step?.text || lesson.finish;
    fields.check.textContent = checkText;
    fields.check.classList.toggle('passed', current.checked);
    fields.hint.hidden = !step?.hint || current.checked;
    fields.hint.textContent = step?.hint ? `Show ${step.hint}` : '';
    fields.next.textContent = !step ? 'Finish' : index === lesson.steps.length - 1 ? 'Complete lesson' : 'Next step';
    fields.next.disabled = !!step && !current.checked;
  }

  window.__tcTutorials = {
    fromTitle,
    open: () => choose('world'),
    isOpen: () => !!chooser?.open,
    close: () => chooser?.close(),
    refresh
  };
})();
