(() => {
  'use strict';

  const challenges = [
    { id: 'bag', category: 'S’organiser', title: 'Le sac du lendemain', prompt: 'Lis l’agenda et glisse dans le sac le matériel prévu pour demain.' },
    { id: 'memo', category: 'Réviser', title: 'Le mémo des méthodes', prompt: 'Retourne les cartes et associe chaque situation à une méthode de travail.' },
    { id: 'plan', category: 'Se repérer', title: 'Le plan du CDI', prompt: 'Déplace le pion sur le plan en suivant les indications.' },
  ];
  const storageKey = 'cdi-challenges-v1';
  const byId = (id) => document.getElementById(id);
  const dialog = byId('challenge-dialog');
  const entry = byId('open-challenges');
  const heading = byId('challenge-title');
  const section = byId('challenge-section');
  const scroll = byId('challenge-scroll');
  const menu = byId('challenge-menu');
  const stage = byId('challenge-stage');
  const stamp = byId('challenge-stamp');
  const back = byId('challenge-back');
  const list = byId('challenge-list');
  const passed = readProgress();
  let opener;
  let currentRun;

  function readProgress() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (Array.isArray(saved)) return new Set(challenges.map(({ id }) => id).filter((id) => saved.includes(id)));
    } catch {
      // Play is still available when local storage is unavailable.
    }
    return new Set();
  }

  function saveProgress() {
    try {
      localStorage.setItem(storageKey, JSON.stringify([...passed]));
    } catch {
      // Keep the result in memory for the current page.
    }
  }

  function stopGame() {
    currentRun?.cleanUp?.();
    currentRun = null;
    stage.replaceChildren();
  }

  function showMenu() {
    stopGame();
    menu.hidden = false;
    stage.hidden = true;
    back.hidden = true;
    stamp.hidden = true;
    section.textContent = 'Mini-jeux';
    heading.textContent = 'Les défis du CDI';
    byId('challenge-progress').textContent = `${passed.size} sur ${challenges.length} réussis`;
    list.innerHTML = challenges.map(({ id, category, title, prompt }) => `
      <li><button type="button" class="challenge-ticket" data-challenge="${id}">
        <span class="ticket-text"><span class="ticket-category">${category}</span>
          <strong>${title}</strong><span class="ticket-prompt">${prompt}</span></span>
        <span class="ticket-action">${passed.has(id) ? '<span class="ticket-passed">Réussi</span>' : '<span aria-hidden="true">→</span>'}</span>
      </button></li>`).join('');
    scroll.scrollTop = 0;
    heading.focus({ preventScroll: true });
  }

  function startGame(challenge) {
    stopGame();
    stage.hidden = false;
    menu.hidden = true;
    back.hidden = false;
    stamp.hidden = true;
    section.textContent = challenge.category;
    heading.textContent = challenge.title;
    scroll.scrollTop = 0;
    const run = { cleanUp: null, solved: false };
    currentRun = run;
    run.cleanUp = window.CdiMinigames[challenge.id].mount(stage, {
      onSolved() {
        if (currentRun !== run || run.solved) return;
        run.solved = true;
        passed.add(challenge.id);
        saveProgress();
        stamp.hidden = false;
        stamp.textContent = 'Défi réussi';
      },
    });
    heading.focus({ preventScroll: true });
  }

  function open(id, from = entry) {
    const challenge = challenges.find((entry) => entry.id === id);
    if (!dialog.open) {
      opener = from;
      dialog.showModal();
    }
    if (challenge) startGame(challenge);
    else showMenu();
  }

  entry.addEventListener('click', () => open());
  list.addEventListener('click', (event) => {
    const target = event.target.closest('[data-challenge]');
    if (target) open(target.dataset.challenge);
  });
  back.addEventListener('click', showMenu);
  byId('challenge-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    stopGame();
    const target = opener?.getClientRects().length ? opener : entry;
    target.focus({ preventScroll: true });
  });
  window.CdiChallenges = { open };
})();
