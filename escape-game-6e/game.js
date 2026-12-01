(() => {
  'use strict';

  const { rooms, mount } = window.CdiPuzzles;
  const storageKey = 'cdi-mystery-v1';
  const puzzleNames = ['Fiche', 'Horaires', 'Coffret', 'Dossier'];
  const destinations = ['à l’accueil', 'au planning', 'au rayonnage', 'au dossier', 'aux archives'];
  const places = [[0, 'Accueil'], [1, 'Table du club'], [2, 'Rayonnage C2'], [4, 'Archives']];
  const deskScenes = ['schedule', 'route', 'review'];
  const itemType = 'application/x-cdi-item';
  const bookReference = '38';
  const propImages = {
    key: 'assets/props/key.webp',
    marker: 'assets/props/marker.webp',
    book: 'assets/book.png',
    report: 'assets/props/report.webp',
  };
  const challengeProps = {
    bag: ['backpack.webp'],
    memo: ['memo-card-method.jpg', 'memo-card-situation.jpg'],
    plan: ['map-pawn.png'],
  };
  const byId = (id) => document.getElementById(id);
  const scene = byId('scene');
  const art = byId('scene-art');
  const hotspots = byId('scene-hotspots');
  const caseBoard = byId('case-board');
  const board = byId('puzzle-content');
  const boardTitle = byId('board-title');
  const boardScroll = byId('board-scroll');
  const hintButton = byId('hint-button');
  const inventory = byId('inventory-items');
  const dialog = byId('game-dialog');
  let state = loadGame();
  let selectedItem = '';
  let dialogOpener;
  let boardOpener;

  const objectPoints = {
    notice: [0.61, 0.235, 'Examiner l’affiche du club', 0.07, 0.18],
    schedule: [0.695, 0.205, 'Examiner le planning', 0.17, 0.17],
    route: [0.352, 0.627, 'Examiner le coffret', 0.135, 0.14],
    review: [0.506, 0.736, 'Examiner le dossier', 0.14, 0.13],
    archives: [0.478, 0.464, 'Examiner le cadenas', 0.065, 0.1],
  };

  function newGame() {
    return {
      started: false, room: 0, shelf: false, shelfStep: 0, bookRead: false,
      solved: [], key: false, boxOpen: false, reportFiled: false, unlocked: false, won: false,
    };
  }

  function loadGame() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved?.started && Number.isInteger(saved.room) && saved.room >= 0 && saved.room <= rooms.length && Array.isArray(saved.solved)) {
        const solved = rooms.flatMap(({ id }) => saved.solved.includes(id) ? [id] : []);
        const progress = { ...newGame(), ...saved, solved, won: Boolean(saved.won && solved.length === rooms.length) };
        if (solved.includes('route')) {
          progress.shelfStep = 5;
          progress.bookRead = true;
          progress.boxOpen = true;
        }
        progress.unlocked = Boolean((progress.unlocked || progress.won) && solved.length === rooms.length);
        return progress;
      }
    } catch {
      // The game also works when the browser blocks storage.
    }
    return newGame();
  }

  function save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // Current play remains available in this tab.
    }
  }

  function announce(message) {
    byId('game-announcement').textContent = message;
  }

  function hasReport() {
    return state.solved.includes('route');
  }

  function inventoryEntries() {
    return [
      ['key', 'Clé en laiton', state.key, state.boxOpen],
      ['marker', 'Marque-place', state.shelfStep === 1, false],
      ['book', 'Livre', state.shelfStep === 3, false],
      ['report', 'Feuillet', hasReport(), state.reportFiled],
    ].filter(([, , present]) => present);
  }

  function hasUsableItem(id) {
    return inventoryEntries().some(([item, , , used]) => item === id && !used);
  }

  function updateDock() {
    const map = byId('room-map');
    const currentPlace = state.shelf ? 2 : [0, 4].includes(state.room) ? state.room : 1;
    map.innerHTML = places.map(([index, name]) => {
      const here = index === currentPlace;
      const solved = index === 1
        ? state.solved.includes('schedule') && state.solved.includes('review')
        : rooms[index] && state.solved.includes(rooms[index].id);
      return `<button type="button" class="room-tab${here ? ' is-active' : ''}${solved ? ' is-complete' : ''}" data-room="${index}"${here ? ' aria-current="location"' : ''}>${name}${solved ? '<span aria-label="résolu">✓</span>' : ''}</button>`;
    }).join('');

    if (!hasUsableItem(selectedItem)) selectedItem = '';
    inventory.innerHTML = '';
    for (const [id, label, , used] of inventoryEntries()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.id = `inventory-${id}`;
      button.dataset.item = id;
      button.className = 'inventory-item';
      button.draggable = !used;
      button.disabled = used;
      button.setAttribute('aria-pressed', String(selectedItem === id));
      button.innerHTML = `<img class="inventory-picture" src="${propImages[id]}" alt="" draggable="false"><span>${label}</span>${used ? '<span aria-hidden="true">✓</span>' : ''}`;
      inventory.append(button);
    }
    if (!inventory.childElementCount) inventory.innerHTML = '<span class="inventory-empty">Aucun objet</span>';
    scene.classList.toggle('has-selected-item', Boolean(selectedItem));

    byId('code-slots').innerHTML = rooms.map(({ id, digit }, index) => {
      const solved = state.solved.includes(id);
      return `<li class="code-slot${solved ? ' is-found' : ''}" title="${puzzleNames[index]}" aria-label="${puzzleNames[index]}, ${solved ? digit : 'à trouver'}">${solved ? digit : '·'}</li>`;
    }).join('');
  }

  function addHotspot(id, point, handler, controls = 'case-board') {
    const [x, y, label, width, height] = point;
    const button = document.createElement('button');
    button.type = 'button';
    button.id = id;
    button.className = 'hotspot';
    button.dataset.x = x;
    button.dataset.y = y;
    button.dataset.width = width;
    button.dataset.height = height;
    button.setAttribute('aria-label', label);
    button.setAttribute('aria-controls', controls);
    button.innerHTML = `<span class="hotspot-core" aria-hidden="true"></span><span class="hotspot-label" aria-hidden="true">${label}</span>`;
    button.addEventListener('click', () => {
      handler(button);
      const currentTrigger = byId(id) || byId('inspect-clue');
      if (controls === 'case-board' && !caseBoard.hidden && currentTrigger) boardOpener = currentTrigger;
    });
    hotspots.append(button);
    if (controls !== 'case-board') return button;
    button.addEventListener('dragover', (event) => {
      if (!event.dataTransfer.types.includes(itemType)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      button.classList.add('is-drop-target');
    });
    button.addEventListener('dragleave', () => button.classList.remove('is-drop-target'));
    button.addEventListener('drop', (event) => {
      if (!event.dataTransfer.types.includes(itemType)) return;
      event.preventDefault();
      button.classList.remove('is-drop-target');
      scene.classList.remove('is-dragging-item');
      const item = event.dataTransfer.getData(itemType);
      if (!hasUsableItem(item)) return;
      selectedItem = item;
      updateDock();
      button.click();
    });
    return button;
  }

  function scenePicture(src, className) {
    const picture = document.createElement('img');
    picture.className = className;
    picture.src = src;
    picture.alt = '';
    picture.draggable = false;
    return picture;
  }

  function addChallengeHotspot(challengeId, point) {
    const button = addHotspot(`mini-${challengeId}`, point, (opener) => {
      window.CdiChallenges.open(challengeId, opener);
    }, 'challenge-dialog');
    button.classList.add('challenge-hotspot');
    button.setAttribute('aria-haspopup', 'dialog');
    const pictures = challengeProps[challengeId].map((filename) =>
      scenePicture(`assets/props/${filename}`, 'challenge-prop'));
    button.querySelector('.hotspot-core').replaceWith(...pictures);
  }

  function placeFiledReport() {
    const isReview = scene.dataset.scene === 'review';
    const dossier = byId(isReview ? 'inspect-clue' : 'inspect-review');
    dossier.prepend(scenePicture(propImages.report, 'filed-report'));
    if (isReview) say('Lina', 'Le feuillet est dans le dossier. Compare la note du club au brouillon pour voir ce qui manque.');
  }

  function positionHotspots() {
    if (!art.naturalWidth || !scene.clientWidth || !scene.clientHeight) return;
    const width = scene.clientWidth;
    const height = scene.clientHeight;
    const scale = Math.max(width / art.naturalWidth, height / art.naturalHeight);
    const drawnWidth = art.naturalWidth * scale;
    const drawnHeight = art.naturalHeight * scale;
    for (const target of hotspots.children) {
      const x = (width - drawnWidth) / 2 + Number(target.dataset.x) * drawnWidth;
      const y = (height - drawnHeight) / 2 + Number(target.dataset.y) * drawnHeight;
      const hitWidth = Number(target.dataset.width) * drawnWidth;
      const sideClearance = target.classList.contains('challenge-hotspot') ? Math.max(24, hitWidth / 2 + 2) : 24;
      target.hidden = /^(go|back|mini)-/.test(target.id) && (x < sideClearance || x > width - sideClearance);
      target.classList.toggle('label-start', x < 97);
      target.classList.toggle('label-end', x > width - 97);
      target.style.left = `${Math.max(28, Math.min(width - 28, x))}px`;
      target.style.top = `${Math.max(34, Math.min(height - 112, y))}px`;
      target.style.setProperty('--hit-width', `${hitWidth}px`);
      target.style.setProperty('--hit-height', `${Number(target.dataset.height) * drawnHeight}px`);
    }
  }

  function showBoard(label, title, markup, hint = '') {
    caseBoard.hidden = false;
    byId('board-label').textContent = label;
    boardTitle.textContent = title;
    board.innerHTML = markup;
    hintButton.hidden = !hint;
    byId('board-footer').hidden = !hint;
    hintButton.dataset.hint = hint;
    boardScroll.scrollTop = 0;
    positionHotspots();
  }

  function closeBoard() {
    caseBoard.hidden = true;
    positionHotspots();
    (boardOpener?.isConnected ? boardOpener : byId('scene-title')).focus({ preventScroll: true });
  }

  function showObject(title, message, action = '') {
    showBoard('Dans le décor', title, `<div class="object-note"><p>${message}</p>${action}</div>`);
    boardTitle.focus({ preventScroll: true });
  }

  function examineKey() {
    state.key = true;
    save();
    renderRoom();
    say('Lina', 'La clé est dans ton inventaire. Elle ouvre le coffret sur la table du club.');
    byId('inventory-key').focus({ preventScroll: true });
    announce('Clé ajoutée à l’inventaire.');
  }

  function solveRoom(room) {
    if (state.solved.includes(room.id)) return;
    state.solved.push(room.id);
    save();
    updateDock();
    announce(`Énigme résolue. Chiffre ${room.digit} ajouté au code.`);
    showSolved(room, true);
  }

  function showSolved(room, newDigit = false) {
    const position = rooms.indexOf(room);
    const hasAll = state.solved.length === rooms.length;
    const next = hasAll ? rooms.length : rooms.findIndex(({ id }) => !state.solved.includes(id));
    const report = newDigit && room.id === 'route' ? '<p>Mme Diallo te donne le feuillet du club. Il rejoint ton inventaire.</p>' : '';
    showBoard('Indice retrouvé', 'Un chiffre pour le casier', `
      <div class="found-note">
        <div class="found-digit" aria-label="Chiffre ${room.digit}">${room.digit}</div>
        <div><p><strong>Position ${position + 1} dans le code</strong></p><p>Le chiffre est affiché en bas de l’écran.</p></div>
      </div>
      ${report}
      <button class="primary-button" id="next-room" type="button">Aller ${destinations[next]}</button>`);
    byId('next-room').addEventListener('click', () => visit(next));
    boardTitle.focus({ preventScroll: true });
  }

  function inspectRoom() {
    const room = rooms[state.room];
    if (!room) {
      showLock();
      return;
    }
    if (state.solved.includes(room.id)) {
      showSolved(room);
      return;
    }
    if (room.id === 'route' && !state.boxOpen) {
      if (selectedItem !== 'key') {
        showObject('Le coffret est fermé', state.key
          ? 'Sélectionne la clé dans ton inventaire, puis clique sur le coffret.'
          : 'Le coffret a une petite serrure. Lina a peut-être trouvé sa clé à l’accueil.');
        return;
      }
      state.boxOpen = true;
      selectedItem = '';
      save();
      updateDock();
      updateSceneArt();
      announce('Le coffret est ouvert. Examine le billet.');
    }
    if (room.id === 'route') {
      showObject('Le billet du coffret', 'Sur l’étagère C2, mets le marque-place à l’emplacement de « La rivière à vélo » avant de prendre le livre. Recopie le numéro inscrit sur sa fiche-repère. Remets le livre à sa place avant d’enlever le marque-place.', '<button class="primary-button" id="go-shelf" type="button">Aller à l’étagère C2</button>');
      byId('go-shelf').addEventListener('click', visitShelf);
      return;
    }
    if (room.id === 'review' && !state.reportFiled) {
      if (selectedItem !== 'report') {
        showObject('Un feuillet manque', hasReport()
          ? 'Sélectionne le feuillet dans ton inventaire, puis clique sur le dossier.'
          : 'Ce dossier attend le feuillet du club. Cherche-le près du coffret.');
        return;
      }
      state.reportFiled = true;
      selectedItem = '';
      save();
      updateDock();
      placeFiledReport();
      announce('Tu as glissé le feuillet dans le dossier.');
    }
    showBoard('Document à examiner', room.title, '', room.hint);
    mount(room.id, board, () => solveRoom(room));
    boardTitle.focus({ preventScroll: true });
  }

  function showLock() {
    showBoard('Le casier des archives', 'Le cadenas à quatre chiffres', `
      <form class="lock-form" novalidate>
        <p>Les chiffres sont rangés dans l’ordre des lieux, de la fiche du club au dernier dossier.</p>
        <div class="lock-wheels" role="group" aria-label="Molettes du cadenas">
          <img class="lock-picture" src="assets/props/lock.webp" alt="" draggable="false">
          <div class="lock-wheel-controls">
            ${rooms.map((_, index) => `<button class="lock-wheel" type="button" data-wheel="${index}" aria-label="Molette ${index + 1}, chiffre 0">0</button>`).join('')}
          </div>
        </div>
        <label for="lock-code">Clique sur les molettes ou saisis le code.</label>
        <input id="lock-code" type="text" inputmode="numeric" maxlength="4" autocomplete="off" pattern="[0-9]{4}">
        <button class="primary-button" id="unlock-case" type="submit">Ouvrir le casier</button>
        <p id="lock-feedback" class="puzzle-feedback" role="status"></p>
      </form>`);
    const form = board.querySelector('form');
    const input = byId('lock-code');
    const wheels = [...form.querySelectorAll('[data-wheel]')];
    function syncWheels() {
      input.value = input.value.replace(/\D/g, '');
      for (const [index, wheel] of wheels.entries()) {
        const digit = input.value[index] || '0';
        wheel.textContent = digit;
        wheel.setAttribute('aria-label', `Molette ${index + 1}, chiffre ${digit}`);
      }
    }
    input.addEventListener('input', syncWheels);
    for (const wheel of wheels) {
      wheel.addEventListener('click', () => {
        const index = Number(wheel.dataset.wheel);
        const digits = input.value.padEnd(rooms.length, '0').split('');
        digits[index] = String((Number(digits[index]) + 1) % 10);
        input.value = digits.join('');
        syncWheels();
      });
    }
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const code = input.value;
      const feedback = byId('lock-feedback');
      if (state.solved.length < rooms.length) {
        feedback.textContent = 'Il reste des chiffres à découvrir. Reviens quand les quatre cases du code sont remplies.';
      } else if (code !== rooms.map(({ digit }) => digit).join('')) {
        feedback.textContent = 'Le cadenas résiste. Vérifie l’ordre des chiffres dans le code affiché en bas.';
        input.select();
      } else {
        state.unlocked = true;
        save();
        renderRoom(true);
        announce('Le tiroir s’ouvre. Clique sur le carnet dans le tiroir.');
      }
    });
    boardTitle.focus({ preventScroll: true });
  }

  function takeNotebook() {
    state.won = true;
    save();
    announce('Le carnet du club est retrouvé.');
    showScreen();
    byId('win-title').focus({ preventScroll: true });
  }

  function say(character, line) {
    byId('character-name').textContent = character;
    byId('character-portrait').dataset.character = { Lina: 'lina', Sami: 'sami' }[character] || 'diallo';
    byId('character-line').textContent = line;
  }

  function updateSceneArt() {
    const view = scene.dataset.scene;
    const backdrop = {
      notice: state.key ? 'key-retrieved' : 'library',
      archives: state.unlocked ? 'recovered' : 'archives',
      shelf: 'shelf',
    }[view] || (state.boxOpen ? 'opened-box' : 'desk');
    const src = `assets/${backdrop}.jpg`;
    if (art.getAttribute('src') !== src) art.src = src;
  }

  function advanceShelf(step, targetId) {
    state.shelfStep = step;
    selectedItem = '';
    save();
    renderRoom();
    (byId(targetId) || byId('scene-title')).focus({ preventScroll: true });
  }

  function openBook() {
    showBoard('La rivière à vélo', 'La fiche-repère', `
      <form class="lock-form book-form" novalidate>
        <div class="book-insert">
          <strong>Fiche-repère • Étagère C2</strong>
          <p>Numéro de repère <span>${bookReference}</span></p>
        </div>
        <label for="book-reference">Recopie le numéro de repère.</label>
        <input id="book-reference" type="text" inputmode="numeric" maxlength="2" autocomplete="off">
        <button class="primary-button" type="submit">Noter le numéro</button>
        <p id="book-feedback" class="puzzle-feedback" role="status"></p>
      </form>`);
    board.querySelector('form').addEventListener('submit', (event) => {
      event.preventDefault();
      if (byId('book-reference').value.trim() !== bookReference) {
        byId('book-feedback').textContent = 'Relis la fiche-repère. Il faut recopier les deux chiffres.';
        return;
      }
      state.bookRead = true;
      selectedItem = 'book';
      save();
      closeBoard();
      updateDock();
      byId('return-book').focus({ preventScroll: true });
      say('Sami', 'Numéro noté. Remets le livre à sa place, devant le marque-place.');
      announce('Numéro noté. Tu peux remettre le livre sur l’étagère.');
    });
    boardOpener = byId('inventory-book');
    boardTitle.focus({ preventScroll: true });
  }

  function shelfProp(id, point, handler, prop) {
    const target = addHotspot(id, point, handler);
    target.prepend(scenePicture(propImages[prop], `shelf-${prop}`));
    return target;
  }

  function renderShelf(focusHeading) {
    const step = state.shelfStep;
    scene.dataset.scene = 'shelf';
    updateSceneArt();
    byId('scene-label').textContent = 'Au rayon des romans';
    byId('scene-title').textContent = 'L’étagère C2';
    const message = {
      0: 'Le marque-place est posé sur la tablette. Suis les étapes du billet.',
      1: 'Sélectionne le marque-place, puis pose-le devant le livre.',
      2: 'La place est repérée. Prends « La rivière à vélo ».',
      3: state.bookRead ? 'Remets le livre à sa place, devant le marque-place.' : 'Ouvre le livre et recopie le numéro de la fiche-repère.',
      4: 'Le livre est à sa place. Retire maintenant le marque-place.',
      5: 'Le livre a retrouvé sa place. Mme Diallo a préparé un feuillet pour toi.',
    }[step];
    say('Sami', state.boxOpen ? message : 'Avant de toucher aux livres, cherche le billet caché dans le coffret de la table du club.');
    addHotspot('back-to-desk', [0.047, 0.641, 'Retourner à la table du club', 0.09, 0.18], () => visit(2));
    const bookAction = step < 4 ? 'Prendre' : 'Examiner';
    const bookPoint = [0.505, 0.493, `${bookAction} « La rivière à vélo »`, 0.144, 0.35];
    if (step === 3) {
      addHotspot('return-book', [0.505, 0.493, 'Remettre le livre sur l’étagère', 0.144, 0.35], () => {
        if (!state.bookRead) {
          say('Sami', 'Il faut relever le numéro avant de remettre le livre.');
          openBook();
          return;
        }
        if (selectedItem !== 'book') {
          say('Sami', 'Sélectionne le livre dans l’inventaire et clique ici, ou fais-le glisser jusqu’à sa place.');
          return;
        }
        advanceShelf(4, 'remove-marker');
        announce('Livre remis à sa place.');
      });
    } else {
      shelfProp('inspect-book', bookPoint, () => {
        if (!state.boxOpen) {
          say('Sami', 'Le billet du coffret indique ce qu’il faut faire ici.');
        } else if (step < 2) {
          say('Sami', 'Si tu prends le livre maintenant, comment retrouveras-tu sa place ? Pose le marque-place avant de le déplacer.');
        } else if (step === 2) {
          advanceShelf(3, 'inventory-book');
          openBook();
          announce('Livre ajouté à l’inventaire.');
        } else if (step === 4) {
          say('Sami', 'Laisse le livre en place. Il reste à retirer le marque-place.');
        } else {
          showSolved(rooms[2]);
        }
      }, 'book');
    }
    if (step === 0) {
      shelfProp('take-marker', [0.417, 0.657, 'Prendre le marque-place', 0.075, 0.055], () => {
        if (!state.boxOpen) {
          say('Sami', 'Va d’abord lire le billet dans le coffret, sur la table du club.');
          return;
        }
        advanceShelf(1, 'inventory-marker');
        announce('Marque-place ajouté à l’inventaire.');
      }, 'marker');
    } else if (step === 1) {
      addHotspot('place-marker', [0.595, 0.652, 'Poser le marque-place devant le livre', 0.075, 0.075], () => {
        if (selectedItem !== 'marker') {
          say('Sami', 'Choisis le marque-place dans ton inventaire avant de le poser.');
          return;
        }
        advanceShelf(2, 'inspect-book');
        announce('Marque-place posé devant le livre.');
      });
    } else if (step < 5) {
      shelfProp('remove-marker', [0.595, 0.652, 'Retirer le marque-place', 0.075, 0.055], () => {
        if (step !== 4) {
          say('Sami', 'Garde le marque-place jusqu’à ce que le livre soit de retour.');
          return;
        }
        advanceShelf(5, 'scene-title');
        solveRoom(rooms[2]);
      }, 'marker');
    }
    updateDock();
    positionHotspots();
    if (focusHeading) byId('scene-title').focus({ preventScroll: true });
  }

  function renderRoom(focusHeading = false) {
    caseBoard.hidden = true;
    boardOpener = null;
    hotspots.replaceChildren();
    if (state.shelf) {
      renderShelf(focusHeading);
      return;
    }
    const room = rooms[state.room];
    const roomId = room?.id || 'archives';
    scene.dataset.scene = roomId;
    updateSceneArt();
    byId('scene-label').textContent = {
      notice: 'Entrée du CDI', schedule: 'Coin lecture', route: 'Coin lecture', review: 'Coin lecture', archives: 'Au fond du CDI',
    }[roomId];
    byId('scene-title').textContent = roomId === 'notice' ? 'L’accueil' : room ? 'La table du club' : 'Les archives';
    const line = !room ? 'Le carnet est dans ce casier. Les quatre chiffres de l’enquête ouvrent son cadenas.' : room.dialogue;
    say(room?.character || 'Mme Diallo', roomId === 'notice' && state.key ? 'L’affiche du club est au-dessus du rayonnage. Visite la table du club quand tu auras lu la consigne.' : line);
    if (roomId === 'archives' && state.unlocked) {
      say('Mme Diallo', 'Tu l’as ouvert ! Prends le carnet dans le tiroir.');
      addHotspot('take-notebook', [0.468, 0.465, 'Prendre le carnet', 0.18, 0.135], takeNotebook);
    } else {
      addHotspot('inspect-clue', objectPoints[roomId], inspectRoom);
    }
    if (roomId === 'notice') {
      if (!state.key) addHotspot('inspect-key', [0.706, 0.505, 'Prendre la clé de Lina', 0.042, 0.13], examineKey);
      addHotspot('go-archives', [0.274, 0.535, 'Aller aux archives', 0.1, 0.23], () => visit(4));
      addHotspot('go-reading-desk', [0.17, 0.66, 'Aller à la table du club', 0.145, 0.11], () => visit(1));
      addChallengeHotspot('bag', [0.208, 0.718, 'Ouvrir le sac du lendemain', 0.055, 0.105]);
    } else if (deskScenes.includes(roomId)) {
      for (const id of deskScenes) {
        if (id === roomId) continue;
        const roomIndex = rooms.findIndex((entry) => entry.id === id);
        addHotspot(`inspect-${id}`, objectPoints[id], () => {
          visit(roomIndex);
          inspectRoom();
        });
      }
      addHotspot('go-to-shelf', [0.35, 0.32, 'Aller à l’étagère C2', 0.16, 0.15], visitShelf);
      addChallengeHotspot('memo', [0.801, 0.773, 'Retourner les cartes du mémo', 0.103, 0.09]);
      if (state.reportFiled) placeFiledReport();
    } else {
      addHotspot('go-back-from-archives', [0.87, 0.47, 'Retourner à l’accueil', 0.12, 0.17], () => visit(0));
      addChallengeHotspot('plan', [0.551, 0.143, 'Déplacer le pion sur le plan', 0.17, 0.11]);
    }
    updateDock();
    positionHotspots();
    if (focusHeading) byId('scene-title').focus({ preventScroll: true });
  }

  function showScreen() {
    byId('opening').hidden = state.started;
    byId('game-play').hidden = !state.started || state.won;
    byId('win-screen').hidden = !state.won;
    byId('restart-game').hidden = !state.started;
    if (state.started && !state.won) renderRoom();
  }

  function visit(index) {
    state.room = index;
    state.shelf = false;
    save();
    renderRoom(true);
  }

  function visitShelf() {
    state.room = 2;
    state.shelf = true;
    save();
    renderRoom(true);
  }

  function showDialog(title, message, restart = false) {
    dialogOpener = document.activeElement;
    byId('dialog-title').textContent = title;
    byId('dialog-text').textContent = message;
    byId('confirm-restart').hidden = !restart;
    byId('close-dialog').textContent = restart ? 'Annuler' : 'Fermer';
    dialog.showModal();
  }

  byId('start-game').addEventListener('click', () => {
    state.started = true;
    save();
    showScreen();
    byId('scene-title').focus({ preventScroll: true });
  });
  byId('room-map').addEventListener('click', (event) => {
    const target = event.target.closest('[data-room]');
    if (!target) return;
    const index = Number(target.dataset.room);
    if (index === 2) visitShelf();
    else visit(index);
  });
  inventory.addEventListener('click', (event) => {
    const item = event.target.closest('[data-item]');
    if (!item) return;
    const id = item.dataset.item;
    if (id === 'book' && state.shelf && !state.bookRead) {
      openBook();
      return;
    }
    selectedItem = selectedItem === id ? '' : id;
    updateDock();
    byId(`inventory-${id}`).focus({ preventScroll: true });
    if (selectedItem) announce('Objet sélectionné. Clique sur l’objet du décor où tu veux l’utiliser.');
  });
  inventory.addEventListener('dragstart', (event) => {
    const item = event.target.closest('[data-item]');
    if (!item?.draggable) return;
    event.dataTransfer.setData(itemType, item.dataset.item);
    event.dataTransfer.effectAllowed = 'move';
    scene.classList.add('is-dragging-item');
  });
  document.addEventListener('dragend', () => {
    scene.classList.remove('is-dragging-item');
    for (const target of hotspots.children) target.classList.remove('is-drop-target');
  });
  byId('how-to-play').addEventListener('click', () => showDialog('Mener l’enquête', 'Clique sur les objets dans les décors. Prends ceux qui peuvent te servir. Glisse un objet de l’inventaire sur le décor, ou sélectionne-le puis clique sur sa destination. Trouve les quatre chiffres et ouvre le casier des archives.'));
  hintButton.addEventListener('click', () => showDialog('Un indice', hintButton.dataset.hint));
  byId('close-board').addEventListener('click', closeBoard);
  scene.parentElement.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !caseBoard.hidden && !dialog.open) closeBoard();
  });
  byId('close-dialog').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    if (dialogOpener?.isConnected && !dialogOpener.closest('[hidden]')) dialogOpener.focus({ preventScroll: true });
  });
  for (const id of ['restart-game', 'win-restart']) {
    byId(id).addEventListener('click', () => showDialog('Recommencer l’enquête ?', 'Les objets et les chiffres trouvés seront remis en place.', true));
  }
  byId('confirm-restart').addEventListener('click', () => {
    state = newGame();
    selectedItem = '';
    save();
    dialog.close();
    showScreen();
    byId('start-game').focus({ preventScroll: true });
  });
  art.addEventListener('load', positionHotspots);
  new ResizeObserver(positionHotspots).observe(scene);
  showScreen();
})();
