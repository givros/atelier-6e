(() => {
  "use strict";

  function render(body, { state, catalog, photoUrl, icon, emit, download, placeContext }) {
    body.innerHTML = `
      <div class="animal-browser-tabs"><span>${icon("browser", 16)} Recherche d’images</span></div>
      <form class="animal-search-form" role="search">
        <label for="animal-search-query" class="visually-hidden">Rechercher sur le Web</label>
        <input id="animal-search-query" name="query" type="search" maxlength="160" autocomplete="off" placeholder="Rechercher sur le Web" required>
        <button type="submit" class="app-button is-primary">${icon("search", 17)} Rechercher</button>
      </form>
      <div class="animal-browser-content"></div>
      <p class="app-status" role="status">Recherche d’images intégrée au bureau</p>
      <div class="file-context browser-image-context" role="group" aria-label="Actions sur l’image" hidden>
        <button type="button" class="app-button" data-browser-action="save-image">${icon("save", 16)} Enregistrer l’image sous…</button>
      </div>`;
    const form = body.querySelector("form");
    const input = form.elements.query;
    const content = body.querySelector(".animal-browser-content");
    const menu = body.querySelector(".browser-image-context");
    const saveImage = menu.querySelector("button");
    const previewSelector = ".animal-browser-preview img";
    let contextImage = "";
    let contextOrigin;
    input.value = state.query;

    function showResults() {
      menu.hidden = true;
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
          <img src="${photoUrl(state.selected)}" alt="${animal.description}" tabindex="0">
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
      emit("browser-search", { query });
      body.querySelector(".app-status").textContent = `Recherche · ${query}`;
      showResults();
    });
    content.addEventListener("click", (event) => {
      const result = event.target.closest("[data-browser-image]");
      if (result) {
        state.selected = result.dataset.browserImage;
        showResults();
        content.querySelector(previewSelector).focus();
      } else {
        const action = event.target.closest("[data-browser-action]")?.dataset.browserAction;
        if (action === "back") {
          state.selected = "";
          showResults();
          content.querySelector("[data-browser-image]")?.focus();
        }
      }
    });
    function openImageMenu(event, image, x, y) {
      const result = image?.closest("[data-browser-image]");
      contextImage = result?.dataset.browserImage || (image?.matches(previewSelector) ? state.selected : "");
      if (!contextImage) return;
      event.preventDefault();
      contextOrigin = result || image;
      placeContext(menu, body, x, y);
      saveImage.focus();
    }

    content.addEventListener("contextmenu", (event) => {
      const image = event.target.closest("img");
      openImageMenu(event, image, event.clientX, event.clientY);
    });
    content.addEventListener("keydown", (event) => {
      if (event.key !== "ContextMenu" && !(event.key === "F10" && event.shiftKey)) return;
      const image = event.target.matches(previewSelector) ? event.target : event.target.querySelector("img");
      if (!image) return;
      const bounds = image.getBoundingClientRect();
      openImageMenu(event, image, bounds.left + 12, bounds.top + 16);
    });
    menu.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      menu.hidden = true;
      contextOrigin?.focus();
    });
    saveImage.addEventListener("click", () => {
      if (menu.hidden || !contextImage) return;
      menu.hidden = true;
      contextOrigin?.focus();
      download(contextImage);
    });
    showResults();
  }

  window.DeclicAnimalBrowser = { render };
})();
