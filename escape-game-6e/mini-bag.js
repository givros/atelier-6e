(() => {
  'use strict';

  const transferType = 'application/x-cdi-bag';
  const items = [
    { id: 'calculator', name: 'Calculatrice' },
    { id: 'novel', name: 'Roman du CDI' },
    { id: 'history', name: 'Cahier d’histoire-géo' },
    { id: 'pencil-case', name: 'Trousse' },
    { id: 'drawings', name: 'Pochette de dessin' },
    { id: 'maths', name: 'Cahier de maths' },
    { id: 'technology', name: 'Classeur de techno' },
    { id: 'music', name: 'Cahier de musique' },
  ];
  const agenda = {
    tuesday: [
      ['8 h 30', 'Histoire-géo', 'Prends ton cahier d’histoire-géo.'],
      ['10 h 00', 'Éducation musicale', 'Apporte ton cahier de musique.'],
      ['11 h 00', 'Technologie', 'Rapporte ton classeur de techno.'],
    ],
    wednesday: [
      ['8 h 30', 'Français', 'Ramène le roman du CDI.'],
      ['10 h 00', 'Mathématiques', 'Prends ton cahier de maths et ta trousse.'],
      ['11 h 00', 'Arts plastiques', 'Apporte ta pochette de dessin.'],
    ],
  };
  const required = new Map([
    ['novel', 'Le roman du CDI est à rapporter en français.'],
    ['maths', 'Le cahier de maths est demandé pour le cours de 10 h.'],
    ['pencil-case', 'La consigne de maths demande aussi ta trousse.'],
    ['drawings', 'La pochette de dessin est demandée en arts plastiques.'],
  ]);
  const extraReason = {
    calculator: 'La calculatrice ne figure pas dans les consignes de mercredi.',
    history: 'Le cahier d’histoire-géo figure sur la page du mardi.',
    music: 'Le cahier de musique figure sur la page du mardi.',
    technology: 'Le classeur de techno figure sur la page du mardi.',
  };

  function propImage(id) {
    return `<img src="assets/props/${id}.webp" alt="" draggable="false">`;
  }

  function mount(container, { onSolved }) {
    const packed = new Set();
    let selected = '';
    let solved = false;
    const root = document.createElement('section');
    root.className = 'mini-bag';
    root.innerHTML = `
      <p class="mini-bag-intro">On est mardi soir. Feuillette l’agenda et prépare ton sac pour demain. Prends seulement le matériel demandé.</p>
      <div class="mini-bag-workspace">
        <section class="mini-bag-agenda" aria-label="Agenda">
          <div class="mini-bag-page-heading">
            <h3>Agenda</h3>
            <div class="mini-bag-days" role="group" aria-label="Choisir le jour">
              <button type="button" data-bag-day="tuesday" aria-pressed="true">Mardi</button>
              <button type="button" data-bag-day="wednesday" aria-pressed="false">Mercredi</button>
            </div>
          </div>
          <dl class="mini-bag-lessons" aria-live="polite"></dl>
        </section>
        <section class="mini-bag-bench" aria-label="Objets sur la table">
          <h3>Sur la table</h3>
          <ul class="mini-bag-items">${items.map(({ id, name }) => `
            <li data-bag-placement="${id}">
              <button type="button" class="mini-bag-object" data-bag-item="${id}" draggable="true" aria-pressed="false">
                ${propImage(id)}<span>${name}</span>
              </button>
            </li>`).join('')}
          </ul>
        </section>
        <section class="mini-bag-satchel" aria-label="Sac">
          <h3>Dans le sac <span class="mini-bag-count"></span></h3>
          <button type="button" class="mini-bag-drop">
            <span class="mini-bag-backpack" aria-hidden="true">
              ${propImage('backpack')}
              <span class="mini-bag-mouth"></span>
            </span>
            <span class="mini-bag-drop-label">Déposer dans le sac</span>
          </button>
          <ul class="mini-bag-packed">${items.map(({ id, name }) => `
            <li hidden>
              <button type="button" data-bag-return="${id}" draggable="true" aria-label="Retirer ${name} du sac">
                ${propImage(id)}<span>${name}</span><span class="mini-bag-remove" aria-hidden="true">×</span>
              </button>
            </li>`).join('')}
          </ul>
        </section>
      </div>
      <div class="mini-bag-actions">
        <p class="mini-bag-status" role="status">Fais glisser un objet dans le sac, ou sélectionne-le puis clique sur « Déposer dans le sac ».</p>
        <button type="button" class="primary-button mini-bag-check">Vérifier le sac</button>
      </div>
      <div class="mini-bag-feedback" role="status" tabindex="-1" hidden></div>`;
    container.append(root);

    const bench = root.querySelector('.mini-bag-bench');
    const satchel = root.querySelector('.mini-bag-satchel');
    const drop = root.querySelector('.mini-bag-drop');
    const mouth = root.querySelector('.mini-bag-mouth');
    const count = root.querySelector('.mini-bag-count');
    const feedback = root.querySelector('.mini-bag-feedback');
    const status = root.querySelector('.mini-bag-status');
    const check = root.querySelector('.mini-bag-check');
    const days = [...root.querySelectorAll('[data-bag-day]')];
    const lessonList = root.querySelector('.mini-bag-lessons');
    const objectButtons = new Map([...root.querySelectorAll('[data-bag-item]')].map((button) => [button.dataset.bagItem, button]));
    const packedButtons = new Map([...root.querySelectorAll('[data-bag-return]')].map((button) => [button.dataset.bagReturn, button]));
    const itemName = new Map(items.map(({ id, name }) => [id, name]));

    function showDay(day) {
      for (const button of days) button.setAttribute('aria-pressed', String(button.dataset.bagDay === day));
      lessonList.innerHTML = agenda[day].map(([time, subject, task]) => `
        <div><dt><span>${time}</span> <strong>${subject}</strong></dt><dd>${task}</dd></div>`).join('');
    }

    function syncItems() {
      for (const [id, button] of objectButtons) {
        const inBag = packed.has(id);
        button.classList.toggle('is-packed', inBag);
        button.setAttribute('aria-pressed', String(selected === id));
        button.disabled = inBag || solved;
        const packedButton = packedButtons.get(id);
        packedButton.parentElement.hidden = !inBag;
        packedButton.disabled = solved;
      }
      count.textContent = packed.size;
      count.setAttribute('aria-label', `${packed.size} ${packed.size === 1 ? 'objet' : 'objets'}`);
      drop.disabled = solved;
      drop.classList.toggle('is-ready', Boolean(selected));
      check.disabled = solved;
    }

    function move(id, toBag) {
      if (solved || !objectButtons.has(id) || packed.has(id) === toBag) return;
      if (toBag) packed.add(id);
      else packed.delete(id);
      if (selected === id) selected = '';
      feedback.hidden = true;
      mouth.innerHTML = [...packed].map(propImage).join('');
      syncItems();
      status.textContent = `${itemName.get(id)} ${toBag ? 'dans le sac' : 'de retour sur la table'}.`;
    }

    function dropZone(element, toBag) {
      element.addEventListener('dragover', (event) => {
        if (solved || !event.dataTransfer.types.includes(transferType)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        element.classList.add('is-over');
      });
      element.addEventListener('dragleave', (event) => {
        if (!element.contains(event.relatedTarget)) element.classList.remove('is-over');
      });
      element.addEventListener('drop', (event) => {
        if (!event.dataTransfer.types.includes(transferType)) return;
        event.preventDefault();
        element.classList.remove('is-over');
        move(event.dataTransfer.getData(transferType), toBag);
      });
    }

    for (const button of days) {
      button.addEventListener('click', () => showDay(button.dataset.bagDay));
    }
    for (const [id, button] of objectButtons) {
      button.addEventListener('click', () => {
        selected = selected === id ? '' : id;
        syncItems();
        status.textContent = selected ? `Tu as sélectionné « ${itemName.get(id)} ». Clique sur « Déposer dans le sac ».`
          : 'Sélectionne un objet sur la table ou fais-le glisser dans le sac.';
      });
    }
    for (const [id, button] of packedButtons) {
      button.addEventListener('click', () => {
        move(id, false);
        objectButtons.get(id).focus();
      });
    }
    root.addEventListener('dragstart', (event) => {
      const item = event.target.closest('[data-bag-item], [data-bag-return]');
      if (!item || solved) return;
      event.dataTransfer.setData(transferType, item.dataset.bagItem || item.dataset.bagReturn);
      event.dataTransfer.effectAllowed = 'move';
    });
    root.addEventListener('dragend', () => {
      bench.classList.remove('is-over');
      satchel.classList.remove('is-over');
    });
    dropZone(bench, false);
    dropZone(satchel, true);
    drop.addEventListener('click', () => {
      if (selected) move(selected, true);
      else status.textContent = 'Sélectionne d’abord un objet sur la table. Pour en retirer un, clique sur son nom dans le sac.';
    });
    check.addEventListener('click', () => {
      const missing = [...required].filter(([id]) => !packed.has(id)).map(([, reason]) => reason);
      const extra = [...packed].filter((id) => !required.has(id)).map((id) => extraReason[id]);
      feedback.hidden = false;
      if (missing.length || extra.length) {
        feedback.innerHTML = `${missing.length ? `<div><strong>À ajouter</strong><ul>${missing.map((reason) => `<li>${reason}</li>`).join('')}</ul></div>` : ''}
          ${extra.length ? `<div><strong>À retirer</strong><ul>${extra.map((reason) => `<li>${reason}</li>`).join('')}</ul></div>` : ''}`;
        feedback.focus();
        return;
      }

      solved = true;
      selected = '';
      syncItems();
      feedback.classList.add('is-solved');
      feedback.innerHTML = '<strong>Sac prêt !</strong> Tu as choisi le matériel demandé pour mercredi.';
      feedback.focus();
      onSolved();
    });

    showDay('tuesday');
    syncItems();
  }

  (window.CdiMinigames ||= {}).bag = { mount };
})();
