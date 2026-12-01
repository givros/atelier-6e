(() => {
  'use strict';

  const pairs = [
    {
      situation: 'J’ai lu les définitions. Je veux savoir si je les connais vraiment.',
      method: 'Je ferme le cahier, je récite une définition de mémoire, puis je vérifie.',
      skill: 'Se tester de mémoire',
    },
    {
      situation: 'Le contrôle a lieu vendredi. Je peux commencer à réviser dès lundi.',
      method: 'Je prévois trois courtes révisions, lundi, mercredi et jeudi.',
      skill: 'Répartir ses révisions',
    },
    {
      situation: 'J’ai commencé l’exercice et je bloque à la question 3.',
      method: 'Je montre ce que j’ai essayé et j’explique à quelle étape je bloque.',
      skill: 'Demander une aide précise',
    },
    {
      situation: 'Mon texte est prêt. La consigne demandait un titre et deux exemples.',
      method: 'Je relis mon texte en vérifiant que le titre et les deux exemples y figurent.',
      skill: 'Vérifier sa réponse',
    },
  ];

  const kindLabels = { situation: 'Situation', method: 'Méthode' };

  function shuffle(cards) {
    for (let index = cards.length - 1; index > 0; index -= 1) {
      const other = Math.floor(Math.random() * (index + 1));
      [cards[index], cards[other]] = [cards[other], cards[index]];
    }
    return cards;
  }

  function mount(container, { onSolved }) {
    const cards = shuffle(pairs.flatMap((pair, pairIndex) => ['situation', 'method'].map((kind) => ({
      kind,
      pairIndex,
      text: pair[kind],
    }))));
    const matched = new Set();
    let revealed = [];

    container.innerHTML = `
      <section class="mini-memo" aria-label="Plateau de cartes">
        <div class="memo-instructions">
          <p>Retourne une carte « Situation » et une carte « Méthode ». Les cartes qui vont ensemble restent visibles.</p>
          <p class="memo-count"><strong>0</strong><span> / ${pairs.length} paires</span></p>
        </div>
        <div class="memo-board">
          ${cards.map(({ kind, pairIndex, text }, index) => `
            <button type="button" class="memo-card" data-memo-card="${index}" data-kind="${kind}" data-pair="${pairIndex}" aria-label="Carte ${index + 1}, ${kindLabels[kind]}, face cachée">
              <span class="memo-card-back" aria-hidden="true">
                <span class="memo-card-kind">${kindLabels[kind]}</span>
              </span>
              <span class="memo-card-front" aria-hidden="true">
                <span class="memo-card-kind">${kindLabels[kind]}</span>
                <span class="memo-card-text">${text}</span>
                <span class="memo-pair-note">✓ ${pairs[pairIndex].skill}</span>
              </span>
            </button>
          `).join('')}
        </div>
        <div class="memo-feedback">
          <p class="memo-status" role="status">Choisis une première carte.</p>
          <button type="button" class="paper-button memo-fold" hidden>Retourner les deux cartes</button>
        </div>
      </section>
    `;

    const board = container.querySelector('.memo-board');
    const buttons = [...board.querySelectorAll('.memo-card')];
    const count = container.querySelector('.memo-count strong');
    const status = container.querySelector('.memo-status');
    const fold = container.querySelector('.memo-fold');

    function showCard(index, face) {
      const button = buttons[index];
      const { kind, text } = cards[index];
      button.dataset.face = face;
      const description = face === 'down' ? 'face cachée' : text;
      const result = face === 'matched' ? ` Paire trouvée. ${pairs[cards[index].pairIndex].skill}.` : '';
      button.setAttribute('aria-label', `Carte ${index + 1}, ${kindLabels[kind]}, ${description}${result}`);
      button.disabled = face === 'matched';
    }

    function coverCards() {
      const [first] = revealed;
      for (const index of revealed) showCard(index, 'down');
      revealed = [];
      fold.hidden = true;
      status.textContent = 'Choisis une autre combinaison.';
      return first;
    }

    board.addEventListener('click', (event) => {
      const button = event.target.closest('.memo-card');
      if (!button || button.disabled) return;
      const index = Number(button.dataset.memoCard);
      if (revealed.length === 2) {
        const alreadyRevealed = revealed.includes(index);
        coverCards();
        if (alreadyRevealed) return;
      }
      if (revealed.includes(index)) return;
      showCard(index, 'up');
      revealed.push(index);

      const [first, second] = revealed;
      const firstCard = cards[first];
      const otherKind = firstCard.kind === 'situation' ? 'Méthode' : 'Situation';
      if (second === undefined) {
        status.textContent = `Retourne une carte « ${otherKind} ».`;
        return;
      }

      const secondCard = cards[second];
      if (firstCard.kind === secondCard.kind || firstCard.pairIndex !== secondCard.pairIndex) {
        status.textContent = firstCard.kind === secondCard.kind
          ? 'Pour former une paire, il faut une situation et une méthode.'
          : 'Cette méthode correspond à une autre situation. Prends le temps de relire les deux cartes.';
        fold.hidden = false;
        return;
      }

      showCard(first, 'matched');
      showCard(second, 'matched');
      matched.add(firstCard.pairIndex);
      count.textContent = matched.size;
      revealed = [];
      const skill = pairs[firstCard.pairIndex].skill;
      if (matched.size === pairs.length) {
        status.textContent = 'Les quatre paires sont réunies. Choisis une méthode à essayer cette semaine.';
        status.tabIndex = -1;
        status.focus({ preventScroll: true });
        onSolved();
        return;
      }
      status.textContent = `Paire trouvée. ${skill}.`;
      buttons.find((candidate) => !candidate.disabled)?.focus({ preventScroll: true });
    });

    fold.addEventListener('click', () => buttons[coverCards()]?.focus({ preventScroll: true }));
  }

  (window.CdiMinigames ||= {}).memo = { mount };
})();
