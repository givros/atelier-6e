(() => {
  'use strict';

  const rooms = [
    {
      id: 'notice',
      title: 'La fiche du club',
      character: 'Lina',
      dialogue: 'Le club va bientôt commencer. Prends la clé que je tiens. Regarde aussi l’affiche du club, au-dessus du rayonnage.',
      digit: 4,
      hint: 'Repère d’abord le document à utiliser. Souligne mentalement les verbes d’action, puis lis la dernière phrase pour trouver ce qu’il faut rendre.',
    },
    {
      id: 'schedule',
      title: 'Les horaires du CDI',
      character: 'Sami',
      dialogue: 'Quelqu’un a entouré mardi et vendredi sur le planning du CDI. Le deuxième chiffre doit être caché derrière. Comparons ces deux journées.',
      digit: 7,
      hint: 'Suis chaque ligne jusqu’à la colonne de l’après-midi. Dans un créneau, l’heure de fermeture est celle de la fin.',
    },
    {
      id: 'route',
      title: 'Le rayonnage C2',
      character: 'Mme Diallo',
      dialogue: 'La clé de Lina ouvre le coffret du rayonnage C2. Suis le billet qu’il contient. Je te donnerai ensuite un feuillet pour le dossier du club.',
      digit: 2,
      hint: 'Imagine que le livre est encore sur l’étagère. Que peux-tu faire tout de suite pour retrouver exactement sa place au retour ?',
    },
    {
      id: 'review',
      title: 'Le mot à terminer',
      character: 'Lina',
      dialogue: 'Glisse le feuillet de Mme Diallo dans le dossier du club. Il te permettra de lire la note et de compléter le message.',
      digit: 6,
      hint: 'Compare la consigne et le brouillon. Coche mentalement chaque information qui figure déjà dans la réponse.',
    },
  ];

  const schedule = [
    ['monday', 'Lundi', ['08:30', '12:05'], ['13:10', '16:30']],
    ['tuesday', 'Mardi', ['09:00', '12:05'], ['13:10', '17:00']],
    ['wednesday', 'Mercredi', ['08:30', '12:05'], null],
    ['thursday', 'Jeudi', ['08:30', '12:05'], ['13:10', '16:00']],
    ['friday', 'Vendredi', ['09:00', '12:05'], ['13:30', '16:15']],
  ];
  const scheduleSteps = [
    { day: 'tuesday', label: 'mardi', time: '17:00', instruction: 'Clique sur l’heure de fermeture du mardi après-midi.' },
    { day: 'friday', label: 'vendredi', time: '16:15', instruction: 'Clique sur l’heure de fermeture du vendredi après-midi.' },
    { day: 'tuesday', instruction: 'Clique sur le nom du jour qui ferme le plus tard.' },
  ];

  function radioGroup(name, question, options) {
    return `
      <fieldset class="puzzle-question">
        <legend>${question}</legend>
        <div class="puzzle-choices">${options.map(([value, label]) => `
          <label class="puzzle-choice"><input type="radio" name="${name}" value="${value}"><span>${label}</span></label>
        `).join('')}</div>
      </fieldset>`;
  }

  function noticePuzzle() {
    return `
      <div class="puzzle-document">
        <h3>Consigne affichée</h3>
        <p>À l’aide de la fiche du club, relève le titre du livre proposé et recopie le jour de la première rencontre. Écris une réponse de deux lignes.</p>
      </div>
      ${radioGroup('source', 'Quel document faut-il utiliser ?', [
        ['opening-hours', 'Le planning des permanences'],
        ['club-sheet', 'La fiche du club'],
        ['borrow-log', 'Le carnet de prêts'],
      ])}
      ${radioGroup('actions', 'Quelles informations faut-il relever ?', [
        ['first-day', 'Le jour de la première rencontre seulement'],
        ['title-only', 'Le titre du livre seulement'],
        ['title-and-day', 'Le titre du livre et le jour de la première rencontre'],
      ])}
      ${radioGroup('product', 'Quelle forme doit prendre ta réponse ?', [
        ['two-lines', 'Deux lignes'],
        ['one-word', 'Un seul mot'],
        ['one-paragraph', 'Un paragraphe de cinq lignes'],
      ])}`;
  }

  function schedulePuzzle() {
    function calendarRange(day, label, period, times) {
      if (!times) return '<span class="puzzle-schedule-closed">Fermé</span>';
      const periodName = period === 'morning' ? 'matin' : 'après-midi';
      const values = times.map((value) => {
        const [hour, minute] = value.split(':');
        const timeLabel = `${Number(hour)} h ${minute}`;
        return `<button type="button" class="puzzle-schedule-time" data-schedule-time="${value}" data-day="${day}" data-period="${period}" aria-label="${label} ${periodName}, ${timeLabel}" aria-pressed="false">${timeLabel}</button>`;
      });
      return `<span class="puzzle-schedule-range">${values.join('<span aria-hidden="true">–</span>')}</span>`;
    }

    return `
      <p class="puzzle-schedule-instruction" aria-live="polite">${scheduleSteps[0].instruction}</p>
      <div class="puzzle-table-wrap">
        <table class="puzzle-table">
          <caption>Planning d’ouverture du CDI</caption>
          <thead><tr><th scope="col">Jour</th><th scope="col">Matin</th><th scope="col">Après-midi</th></tr></thead>
          <tbody>${schedule.map(([day, label, morning, afternoon]) => `
            <tr${day === 'tuesday' || day === 'friday' ? ' class="puzzle-schedule-target"' : ''}>
              <th scope="row"><button type="button" class="puzzle-schedule-day" data-schedule-day="${day}" aria-pressed="false">${label}</button></th>
              <td>${calendarRange(day, label, 'morning', morning)}</td>
              <td>${calendarRange(day, label, 'afternoon', afternoon)}</td>
            </tr>`).join('')}</tbody>
        </table>
      </div>`;
  }

  function prepareSchedule(form, feedback) {
    let stage = 0;
    const instruction = form.querySelector('.puzzle-schedule-instruction');
    form.querySelector('.puzzle-submit').remove();
    form.querySelector('.puzzle-table').addEventListener('click', (event) => {
      const button = event.target.closest('button');
      const step = scheduleSteps[stage];
      if (!button || !step) return;
      const { scheduleDay, scheduleTime, day, period } = button.dataset;
      let error = '';

      if (step.time) {
        if (!scheduleTime) error = 'Clique sur une heure du planning. Tu choisiras un jour à la fin.';
        else if (day !== step.day) error = `Cherche la ligne du ${step.label}.`;
        else if (period !== 'afternoon') error = 'Regarde la colonne Après-midi.';
        else if (scheduleTime !== step.time) error = 'La fermeture correspond à la fin du créneau.';
      } else if (!scheduleDay) {
        error = 'Clique sur le nom du jour, dans la première colonne.';
      } else if (scheduleDay !== step.day) {
        error = 'Compare les deux heures de fermeture que tu as marquées.';
      }

      feedback.textContent = error;
      feedback.classList.toggle('is-error', Boolean(error));
      if (error) return;
      button.classList.add('is-marked');
      button.setAttribute('aria-pressed', 'true');
      stage += 1;
      const next = scheduleSteps[stage];
      if (next) instruction.textContent = next.instruction;
      else {
        instruction.textContent = 'Les deux heures sont repérées et la comparaison est juste.';
        form.requestSubmit();
      }
    });

    return () => scheduleSteps[stage]?.instruction || '';
  }

  function reviewPuzzle() {
    return `
      <div class="puzzle-document">
        <h3>Consigne et note du club</h3>
        <p>Dans ton message, indique le lieu et l’heure du rendez-vous, puis précise ce que chacun doit apporter.</p>
        <p>Le groupe se retrouve à l’entrée du CDI à 12 h 35. Chaque élève apporte son carnet de lecture.</p>
      </div>
      <div class="puzzle-document puzzle-draft">
        <h3>Message en cours</h3>
        <p>Nous nous retrouvons à l’entrée du CDI à 12 h 35.</p>
      </div>
      ${radioGroup('omission', 'Qu’est-ce qui a été oublié dans le message ?', [
        ['place', 'Le lieu du rendez-vous'],
        ['time', 'L’heure du rendez-vous'],
        ['item', 'Ce que chacun doit apporter'],
      ])}
      <label class="puzzle-field">
        <span>Complète la phrase « Chacun apporte … » en écrivant seulement le nom de l’objet.</span>
        <input type="text" name="correction" maxlength="70" autocomplete="off">
      </label>`;
  }

  function noticeError(data) {
    if (!data.get('source')) return 'Choisis le document à utiliser.';
    if (data.get('source') !== 'club-sheet') return 'Relis le début de la consigne. Il indique le document à utiliser.';
    if (!data.get('actions')) return 'Choisis les informations à relever.';
    if (data.get('actions') !== 'title-and-day') return 'Repère les deux verbes d’action. Ton choix doit couvrir les deux informations demandées.';
    if (!data.get('product')) return 'Choisis la forme de la réponse.';
    if (data.get('product') !== 'two-lines') return 'La dernière phrase indique sous quelle forme tu dois rendre ta réponse.';
    return '';
  }

  function reviewError(data) {
    if (!data.get('omission')) return 'Choisis l’information qui manque au message.';
    if (data.get('omission') !== 'item') return 'Le lieu et l’heure figurent déjà dans le brouillon. Relis la dernière demande de la consigne.';
    const correction = String(data.get('correction') ?? '').normalize('NFC')
      .toLocaleLowerCase('fr').trim().replace(/\s+/gu, ' ').replace(/[.!?]$/u, '').trim();
    if (!correction) return 'Écris le nom de l’objet à apporter.';
    if (!/^(?:(?:un|le|son) )?carnet de lecture$/u.test(correction)) {
      return 'Cherche dans la note du club ce que chaque élève doit apporter. Précise le type de carnet.';
    }
    return '';
  }

  const puzzles = {
    notice: { render: noticePuzzle, check: noticeError },
    schedule: { render: schedulePuzzle, prepare: prepareSchedule },
    review: { render: reviewPuzzle, check: reviewError },
  };

  function mount(roomId, container, onSolved) {
    const puzzle = puzzles[roomId];
    if (!puzzle) return;
    container.innerHTML = `
      <form class="puzzle-form puzzle-form--${roomId}" novalidate>
        ${puzzle.render()}
        <div class="puzzle-controls">
          <button type="submit" class="puzzle-submit">Vérifier</button>
          <p class="puzzle-feedback" role="status" aria-live="polite"></p>
        </div>
      </form>`;
    const form = container.querySelector('.puzzle-form');
    const feedback = form.querySelector('.puzzle-feedback');
    const check = puzzle.prepare ? puzzle.prepare(form, feedback) : () => puzzle.check(new FormData(form));
    let solved = false;
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (solved) return;
      const error = check();
      feedback.textContent = error || 'Énigme résolue.';
      feedback.classList.toggle('is-error', Boolean(error));
      if (error) return;
      solved = true;
      for (const control of form.elements) control.disabled = true;
      onSolved();
    });
  }

  window.CdiPuzzles = { rooms, mount };
})();
