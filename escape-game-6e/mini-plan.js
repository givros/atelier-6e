(() => {
  'use strict';

  const columns = 'ABCDEF';
  const height = 5;
  const landmarks = {
    A5: { label: 'Accueil', asset: 'reception' },
    C2: { label: 'Rayon des romans', asset: 'bookshelf' },
    E4: { label: 'Table du club', asset: 'table' },
    F1: { label: 'Archives', asset: 'cabinet' },
  };
  const furnishings = {
    B2: { label: 'Étagère', asset: 'bookshelf' },
    B3: { label: 'Étagère', asset: 'bookshelf' },
    D1: { label: 'Rayonnage', asset: 'bookshelf' },
    D2: { label: 'Rayonnage', asset: 'bookshelf' },
    D4: { label: 'Chariot', asset: 'cart' },
    E2: { label: 'Fauteuil', asset: 'armchair' },
  };
  const directions = {
    ArrowUp: [0, -1],
    ArrowRight: [1, 0],
    ArrowDown: [0, 1],
    ArrowLeft: [-1, 0],
  };
  const routes = [
    {
      start: 'A5',
      goal: 'C2',
      title: 'Un billet pour Sami',
      instruction: 'Depuis l’accueil, suis le trajet inscrit sur le billet pour rejoindre le rayon des romans.',
      writtenSteps: ['Avance d’une case vers le nord.', 'Avance de deux cases vers l’est.', 'Avance de deux cases vers le nord.'],
      path: ['A4', 'B4', 'C4', 'C3', 'C2'],
    },
    {
      start: 'C2',
      goal: 'F1',
      title: 'Un retour aux archives',
      instruction: 'Passe par la table du club, puis rejoins les archives en huit déplacements maximum. Choisis ton trajet en contournant les meubles.',
      via: 'E4',
      limit: 8,
    },
  ];

  function getTile(column, row) {
    return columns[column] && row > 0 && row <= height ? `${columns[column]}${row}` : '';
  }

  function propImage(asset, className) {
    return `<img class="${className}" src="assets/props/map-${asset}.png" alt="" draggable="false">`;
  }

  function renderTile(tile) {
    const landmark = landmarks[tile];
    const obstacle = furnishings[tile];
    const prop = landmark || obstacle;
    const label = landmark ? `${tile}, ${landmark.label}` : obstacle ? `${tile}, ${obstacle.label}, passage bloqué` : tile;
    return `
      <button class="mini-plan-tile${landmark ? ' is-landmark' : obstacle ? ' is-furniture' : ''}"
        type="button" aria-label="${label}" tabindex="-1" data-tile="${tile}">
        ${prop ? propImage(prop.asset, 'mini-plan-prop') : ''}
        ${landmark ? `<span class="mini-plan-place" aria-hidden="true">${landmark.label}</span>` : ''}
      </button>`;
  }

  function mount(container, { onSolved }) {
    container.innerHTML = `
      <div class="mini-plan">
        <div class="mini-plan-sheet">
          <div class="mini-plan-map-heading"><strong>Plan de circulation</strong><span>↑ Nord · Est →</span></div>
          <div class="mini-plan-map" role="group" aria-label="Plan quadrillé du CDI" aria-describedby="mini-plan-controls-note">
            <span aria-hidden="true"></span>
            ${[...columns].map((column) => `<span aria-hidden="true">${column}</span>`).join('')}
            ${Array.from({ length: height }, (_, i) => `
              <span aria-hidden="true">${i + 1}</span>
              ${[...columns].map((column) => renderTile(`${column}${i + 1}`)).join('')}
            `).join('')}
          </div>
          <div class="mini-plan-legend">
            <span>${propImage('pawn', 'mini-plan-legend-pawn')} Pion</span>
            <span>${propImage('cart', 'mini-plan-legend-furniture')} Case brune · passage bloqué</span>
            <span><i class="mini-plan-legend-goal" aria-hidden="true"></i> Arrivée</span>
          </div>
          ${propImage('pawn', 'mini-plan-pawn')}
        </div>
        <div class="mini-plan-note">
          <p class="mini-plan-round"></p>
          <h3 class="mini-plan-title"></h3>
          <p class="mini-plan-instruction"></p>
          <ol class="mini-plan-directions"></ol>
          <p class="mini-plan-progress"></p>
          <p class="mini-plan-controls-note" id="mini-plan-controls-note">Clique sur une case voisine ou utilise les flèches du clavier sur le plan.</p>
          <div class="mini-plan-actions">
            <button type="button" class="mini-plan-undo">Annuler le pas</button>
            <button type="button" class="mini-plan-reset">Repartir du départ</button>
            <button type="button" class="mini-plan-next" hidden>Trajet suivant</button>
          </div>
          <p class="mini-plan-feedback" role="status"></p>
        </div>
      </div>`;

    const map = container.querySelector('.mini-plan-map');
    const tiles = new Map([...map.querySelectorAll('[data-tile]')].map((tile) => [tile.dataset.tile, tile]));
    const pawn = container.querySelector('.mini-plan-pawn');
    const roundLabel = container.querySelector('.mini-plan-round');
    const title = container.querySelector('.mini-plan-title');
    const instruction = container.querySelector('.mini-plan-instruction');
    const steps = container.querySelector('.mini-plan-directions');
    const progress = container.querySelector('.mini-plan-progress');
    const undo = container.querySelector('.mini-plan-undo');
    const reset = container.querySelector('.mini-plan-reset');
    const next = container.querySelector('.mini-plan-next');
    const feedback = container.querySelector('.mini-plan-feedback');
    let round = 0;
    let trail = [];
    let arrived = false;

    function say(message, tone = '') {
      feedback.textContent = message;
      feedback.dataset.tone = tone;
    }

    function renderTrail() {
      const { goal, via, limit } = routes[round];
      const here = trail.at(-1);
      const moves = trail.length - 1;
      for (const [location, tile] of tiles) {
        const isHere = location === here;
        tile.classList.toggle('is-current', isHere);
        tile.classList.toggle('is-trail', trail.includes(location) && !isHere);
        tile.classList.toggle('is-goal', location === goal && !arrived);
        tile.classList.toggle('is-waypoint', location === via && !trail.includes(location));
        if (isHere) tile.setAttribute('aria-current', 'location');
        else tile.removeAttribute('aria-current');
        tile.tabIndex = isHere ? 0 : -1;
      }
      tiles.get(here).append(pawn);
      const position = `Pion · ${here}${landmarks[here] ? ` · ${landmarks[here].label}` : ''}`;
      const count = limit ? ` · ${moves} / ${limit} pas` : '';
      progress.textContent = position + count;
      undo.disabled = arrived || moves === 0;
      reset.disabled = arrived || moves === 0;
      next.hidden = !arrived || round === routes.length - 1;
    }

    function startRound() {
      const route = routes[round];
      trail = [route.start];
      arrived = false;
      roundLabel.textContent = `Trajet ${round + 1} sur ${routes.length}`;
      title.textContent = route.title;
      instruction.textContent = route.instruction;
      steps.hidden = !route.writtenSteps;
      steps.replaceChildren(...(route.writtenSteps || []).map((step) => {
        const item = container.ownerDocument.createElement('li');
        item.textContent = step;
        return item;
      }));
      say(round === 0 ? 'Sami t’attend au rayon des romans.' : 'La table du club est signalée sur le plan.');
      renderTrail();
    }

    function move(target) {
      if (arrived) return;
      if (!target) {
        say('Le bord du plan est atteint. Essaie une autre direction.', 'error');
        return;
      }
      const here = trail.at(-1);
      const distance = Math.abs(columns.indexOf(here[0]) - columns.indexOf(target[0]))
        + Math.abs(Number(here[1]) - Number(target[1]));
      if (distance !== 1) {
        say('Déplace le pion d’une case à la fois, sans diagonale.', 'error');
        return;
      }
      if (furnishings[target]) {
        say('Un meuble bloque ce passage. Cherche une case libre.', 'error');
        return;
      }

      const { goal, via, limit, path } = routes[round];
      const moves = trail.length - 1;
      if (path && path[moves] !== target) {
        say('Relis le billet et repère la direction de ton prochain pas.', 'error');
        return;
      }
      if (limit && moves >= limit) {
        say('Tu as utilisé les huit pas. Annule un pas ou repars du départ.', 'error');
        return;
      }
      if (target === goal && via && !trail.includes(via)) {
        say('Passe d’abord par la table du club, en E4.', 'error');
        return;
      }

      trail.push(target);
      arrived = target === goal;
      renderTrail();
      tiles.get(target).focus({ preventScroll: true });
      if (arrived) {
        say(round === 0 ? 'Sami a reçu le billet.' : 'Tu as atteint les archives en passant par la table du club.', 'success');
        if (round === routes.length - 1) onSolved();
        return;
      }
      if (limit && moves + 1 === limit) {
        say('Il ne reste aucun pas. Annule ou cherche un trajet plus court.', 'error');
        return;
      }
      say(target === via ? 'La table du club est atteinte. Continue vers les archives.' : `Tu es en ${target}.`);
    }

    map.addEventListener('click', (event) => {
      const tile = event.target.closest('[data-tile]');
      if (!tile || arrived) return;
      if (tile.dataset.tile === trail.at(-1)) {
        say(`Ton pion est en ${tile.dataset.tile}. Choisis une case voisine.`);
        return;
      }
      move(tile.dataset.tile);
    });
    map.addEventListener('keydown', (event) => {
      const offset = directions[event.key];
      if (!Array.isArray(offset)) return;
      event.preventDefault();
      const [x, y] = offset;
      const here = trail.at(-1);
      move(getTile(columns.indexOf(here[0]) + x, Number(here[1]) + y));
    });
    undo.addEventListener('click', () => {
      if (trail.length <= 1 || arrived) return;
      trail.pop();
      renderTrail();
      say(`Dernier pas annulé. Ton pion est en ${trail.at(-1)}.`);
      tiles.get(trail.at(-1)).focus({ preventScroll: true });
    });
    reset.addEventListener('click', () => {
      startRound();
      tiles.get(trail[0]).focus({ preventScroll: true });
    });
    next.addEventListener('click', () => {
      round++;
      startRound();
      tiles.get(trail[0]).focus({ preventScroll: true });
    });

    startRound();
  }

  (window.CdiMinigames ||= {}).plan = { mount };
})();
