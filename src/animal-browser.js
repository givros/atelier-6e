(() => {
  "use strict";

  function render(body, { state, catalog, photoUrl, icon, emit, download, placeContext }) {
    body.innerHTML = `
      <nav class="animal-browser-tabs" aria-label="Onglets du navigateur"></nav>
      <form class="animal-search-form" role="search">
        <label for="animal-search-query" class="visually-hidden">Rechercher sur le Web</label>
        <input id="animal-search-query" name="query" type="search" maxlength="160" autocomplete="off" placeholder="Rechercher sur le Web" required>
        <button type="submit" class="app-button is-primary">${icon("search", 17)} Rechercher</button>
      </form>
      <div class="animal-browser-content"></div>
      <p class="app-status" role="status">Recherche d’images intégrée au bureau</p>
      <div class="file-context browser-image-context" role="menu" aria-label="Actions sur l’image" tabindex="-1" hidden>
        <button type="button" role="menuitem" tabindex="-1" data-browser-action="open-image">Ouvrir l’image dans un nouvel onglet</button>
        <button type="button" role="menuitem" tabindex="-1" data-browser-action="save-image">Enregistrer l’image sous…</button>
        <button type="button" role="menuitem" tabindex="-1" data-browser-action="copy-image">Copier l’image</button>
        <button type="button" role="menuitem" tabindex="-1" data-browser-action="image-info">Afficher les informations de l’image</button>
      </div>
      <dialog class="site-dialog animal-browser-info" aria-labelledby="animal-browser-info-title">
        <form method="dialog">
          <h3 id="animal-browser-info-title">Informations sur l’image</h3>
          <p>Nom <strong data-image-field="name"></strong></p>
          <p>Type <strong>Image JPEG</strong></p>
          <p>Dimensions <strong data-image-field="size"></strong></p>
          <button type="submit" class="app-button">Fermer</button>
        </form>
      </dialog>`;
    const form = body.querySelector("form");
    const input = form.elements.query;
    const content = body.querySelector(".animal-browser-content");
    const tabs = body.querySelector(".animal-browser-tabs");
    const status = body.querySelector(".app-status");
    const menu = body.querySelector(".browser-image-context");
    const info = body.querySelector(".animal-browser-info");
    const clipboardAvailable = Boolean(navigator.clipboard?.write && window.ClipboardItem);
    if (!clipboardAvailable) menu.querySelector("[data-browser-action=copy-image]").hidden = true;
    const menuItems = Array.from(menu.querySelectorAll("button:not([hidden])"));
    const imageTabs = new Set();
    let activeTab = "";
    let contextImage = "";
    let contextOrigin;
    let contextPhoto;
    input.value = state.query;

    function renderTabs() {
      tabs.innerHTML = `<button type="button" class="animal-browser-tab" data-browser-tab=""${activeTab ? "" : ' aria-current="page"'}>
        ${icon("browser", 16)} Recherche d’images</button>` +
        [...imageTabs].map((id) => `<div class="animal-browser-image-tab">
          <button type="button" class="animal-browser-tab" data-browser-tab="${id}"${activeTab === id ? ' aria-current="page"' : ""}>
            ${catalog[id].label}</button>
          <button type="button" class="animal-browser-close-tab" data-browser-close-tab="${id}" aria-label="Fermer l’onglet ${catalog[id].label}">
            ${icon("close", 14)}</button>
        </div>`).join("");
    }

    function showResults() {
      menu.hidden = true;
      renderTabs();
      if (activeTab) {
        content.innerHTML = `<div class="animal-browser-image-page">
          <img src="${photoUrl(activeTab)}" alt="${catalog[activeTab].description}" data-browser-source="${activeTab}" tabindex="0">
        </div>`;
        return;
      }
      if (!state.query) {
        content.innerHTML = `<div class="animal-browser-home">${icon("browser", 42)}
          <h3>Recherche d’images</h3><p>Saisis des mots-clés dans la barre de recherche.</p></div>`;
        return;
      }
      const results = window.DeclicAnimalRubric.imageResults(state.query);
      if (state.selected) {
        const animal = catalog[state.selected];
        content.innerHTML = `<div class="animal-browser-preview">
          <button type="button" class="app-button" data-browser-action="back">← Retour aux images</button>
          <img src="${photoUrl(state.selected)}" alt="${animal.description}" data-browser-source="${state.selected}" tabindex="0">
          <strong>${animal.label}</strong></div>`;
        return;
      }
      content.innerHTML = `<h3>Images</h3><div class="animal-search-results">${results.length
        ? results.map((id) => `<button type="button" class="animal-image-result" data-browser-image="${id}">
            <img src="${photoUrl(id)}" alt=""><span>${catalog[id].label}</span>
          </button>`).join("")
        : "<p>Aucune image trouvée. Essaie d’autres mots-clés.</p>"}</div>`;
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const query = input.value.trim();
      if (!query) return;
      state.query = query;
      state.selected = "";
      activeTab = "";
      emit("browser-search", { query });
      status.textContent = `Recherche · ${query}`;
      showResults();
    });
    tabs.addEventListener("click", (event) => {
      const close = event.target.closest("[data-browser-close-tab]");
      const tab = event.target.closest("[data-browser-tab]");
      if (close) {
        const id = close.dataset.browserCloseTab;
        imageTabs.delete(id);
        if (activeTab === id) activeTab = "";
      } else if (tab) {
        activeTab = tab.dataset.browserTab;
      } else {
        return;
      }
      showResults();
      tabs.querySelector("[aria-current=page]").focus();
    });
    content.addEventListener("click", (event) => {
      const result = event.target.closest("[data-browser-image]");
      if (result) {
        state.selected = result.dataset.browserImage;
        showResults();
        content.querySelector("[data-browser-source]").focus();
      } else {
        const action = event.target.closest("[data-browser-action]")?.dataset.browserAction;
        if (action === "back") {
          const previous = state.selected;
          state.selected = "";
          showResults();
          content.querySelector(`[data-browser-image="${previous}"]`)?.focus();
        }
      }
    });
    function openImageMenu(event, image, x, y, keyboard = false) {
      const result = image?.closest("[data-browser-image]");
      contextImage = result?.dataset.browserImage || image?.dataset.browserSource;
      if (!contextImage) return;
      event.preventDefault();
      contextOrigin = result || image;
      contextPhoto = image;
      placeContext(menu, body, x, y);
      (keyboard ? menuItems[0] : menu).focus();
    }

    function closeImageMenu() {
      menu.hidden = true;
      contextOrigin?.focus();
    }

    function openImage(id) {
      imageTabs.add(id);
      activeTab = id;
      showResults();
      content.querySelector("[data-browser-source]").focus();
    }

    function pngBlob(image) {
      return image.decode().then(() => new Promise((resolve, reject) => {
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        canvas.getContext("2d").drawImage(image, 0, 0);
        canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Image encoding failed")), "image/png");
      }));
    }

    async function copyImage(image) {
      try {
        await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob(image) })]);
        status.textContent = "Image copiée.";
      } catch {
        status.textContent = "Le navigateur n’a pas autorisé la copie de cette image.";
      }
    }

    async function showImageInfo(id, image) {
      info.querySelector('[data-image-field="name"]').textContent = `${catalog[id].label}.jpg`;
      const size = info.querySelector('[data-image-field="size"]');
      size.textContent = "Lecture en cours…";
      info.showModal();
      try {
        await image.decode();
        size.textContent = `${image.naturalWidth} × ${image.naturalHeight} pixels`;
      } catch {
        size.textContent = "Indisponibles";
      }
    }

    content.addEventListener("contextmenu", (event) => {
      const image = event.target.closest("img");
      openImageMenu(event, image, event.clientX, event.clientY);
    });
    content.addEventListener("keydown", (event) => {
      if (event.key !== "ContextMenu" && !(event.key === "F10" && event.shiftKey)) return;
      const image = event.target.matches("[data-browser-source]") ? event.target : event.target.querySelector("img");
      if (!image) return;
      const bounds = image.getBoundingClientRect();
      openImageMenu(event, image, bounds.left + 12, bounds.top + 16, true);
    });
    menu.addEventListener("keydown", (event) => {
      if (event.key === "Escape" || event.key === "Tab") {
        if (event.key === "Escape") event.preventDefault();
        closeImageMenu();
        return;
      }
      const index = menuItems.indexOf(document.activeElement);
      const last = menuItems.length - 1;
      const directions = {
        ArrowDown: index < last ? index + 1 : 0,
        ArrowUp: index <= 0 ? last : index - 1,
        Home: 0,
        End: last,
      };
      if (!Object.hasOwn(directions, event.key)) return;
      event.preventDefault();
      menuItems[directions[event.key]].focus();
    });
    menu.addEventListener("click", (event) => {
      const action = event.target.closest("[data-browser-action]")?.dataset.browserAction;
      if (menu.hidden || !contextImage) return;
      if (!action) return;
      closeImageMenu();
      if (action === "open-image") openImage(contextImage);
      if (action === "save-image") download(contextImage);
      if (action === "copy-image") copyImage(contextPhoto);
      if (action === "image-info") showImageInfo(contextImage, contextPhoto);
    });
    showResults();
  }

  window.DeclicAnimalBrowser = { render };
})();
