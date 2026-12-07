(() => {
  "use strict";

  if (document.documentElement.dataset.mode !== "animal") return;
  const rubric = window.DeclicAnimalRubric;
  const workspace = window.Declic;
  const content = document.getElementById("mission-content");
  const storageKey = "declic-animal-assessment-v1";
  const hosted = window.DeclicAnimalHosted;
  const endpoint = hosted?.endpoint ?? "/api/animal-assessment/submissions";
  const checks = [
    ["search", "Ouvre le navigateur et recherche une image de chien."],
    ["download", "Télécharge la photo dans <b>Téléchargements</b>."],
    ["folder", "Crée un dossier <b>Animal</b>."],
    ["title", "Écris un titre <b>centré et en gras</b>."],
    ["identity", "Renseigne <b>Prénom</b> et <b>Âge</b> sur deux lignes. Précise l’unité de l’âge."],
    ["italic", "Mets le prénom en <b>italique</b>."],
    ["underline", "<b>Souligne le nombre</b> qui indique l’âge."],
    ["image", "Insère la photo téléchargée."],
    ["save", "Enregistre le document dans <b>Animal</b>."],
  ];
  const workspaceChanges = new Set([
    "browser-search", "browser-download", "writer-change", "file-save", "file-move",
    "file-trash", "file-restore", "folder-create", "folder-rename",
  ]);
  let state = load();
  let busy = false;

  function newCopy() {
    return { activity: {}, pending: null, receipt: null };
  }

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved && typeof saved.activity === "object" && saved.activity) {
        return { activity: saved.activity, pending: saved.pending, receipt: saved.receipt };
      }
    } catch {
      // The current copy is still usable in memory.
    }
    return newCopy();
  }

  function persist() {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state));
    } catch {
      // Keep the current copy and submission in memory.
    }
  }

  document.querySelector("#missions-panel .mission-index").hidden = true;
  document.getElementById("mission-progress").hidden = true;
  document.getElementById("mission-count").textContent = "/20";
  document.getElementById("mission-count").setAttribute("aria-label", "Sur vingt points");

  content.innerHTML = `
    <article class="animal-subject" aria-labelledby="animal-subject-title">
      <div class="animal-task-body">
        <h3 id="animal-subject-title">Présente un chien</h3>
        <p>Crée une fiche pour le club animalier. Choisis le prénom et l’âge du chien.</p>
        <fieldset class="animal-checklist" aria-describedby="animal-checklist-help">
          <legend>Liste de vérification</legend>
          <p id="animal-checklist-help">Ordre libre. Les cases se cochent seules.</p>
          <ul>${checks.map(([id, label]) => `<li><label><input type="checkbox" value="${id}" data-animal-check disabled><span>${label}</span></label></li>`).join("")}</ul>
        </fieldset>
      </div>
      <div class="animal-actions">
        <div id="animal-submission-state"></div>
        <p class="animal-submit-status" id="animal-submit-status" role="status"></p>
      </div>
    </article>
    <dialog class="site-dialog animal-hand-in" id="animal-hand-in" aria-labelledby="animal-hand-in-title">
      <form id="animal-identity">
        <div class="dialog-title"><h2 id="animal-hand-in-title">Rendre ma fiche</h2></div>
        <p id="animal-save-notice" hidden>Ton document a des modifications à enregistrer. Seule la version enregistrée sera corrigée.</p>
        <label>Prénom de l’élève<input name="firstName" required maxlength="60" autocomplete="given-name"></label>
        <label>Nom de l’élève<input name="lastName" required maxlength="60" autocomplete="family-name"></label>
        <label>Classe<input name="className" required maxlength="16" spellcheck="false"></label>
        <div class="dialog-footer">
          <button type="button" class="header-button" id="animal-cancel">Revenir au bureau</button>
          <button type="submit" class="app-button is-primary">Confirmer la remise</button>
        </div>
      </form>
    </dialog>`;
  const dialog = content.querySelector("#animal-hand-in");
  const form = content.querySelector("#animal-identity");
  const submissionState = content.querySelector("#animal-submission-state");
  const status = content.querySelector("#animal-submit-status");
  const checklistStatus = document.getElementById("mission-status");
  const boxes = Array.from(content.querySelectorAll("[data-animal-check]"));

  function refreshChecklist() {
    if (state.receipt) return;
    const evidence = state.pending?.evidence ?? { files: workspace.inspectFiles(), activity: state.activity };
    const draft = state.pending ? null : workspace.inspectWriterDraft();
    const progress = rubric.checklistProgress(evidence, draft);
    let updated = false;
    let count = 0;
    for (const box of boxes) {
      const checked = progress[box.value];
      count += Number(checked);
      if (box.checked === checked) continue;
      box.checked = checked;
      updated = true;
    }
    if (updated) checklistStatus.textContent = `${count} étapes validées sur ${boxes.length}.`;
  }

  function renderSubmission() {
    content.querySelector(".animal-subject").classList.toggle("is-submitted", Boolean(state.receipt));
    if (state.receipt) {
      submissionState.innerHTML = '<div class="animal-receipt" tabindex="-1"><strong>Copie rendue</strong><span>Note enregistrée dans l’espace professeur.</span></div><button type="button" id="animal-next-copy" class="app-button">Nouvelle copie</button>';
    } else if (state.pending) {
      submissionState.innerHTML = '<button type="button" id="animal-retry" class="app-button is-primary">Réessayer l’envoi</button>';
      submissionState.firstElementChild.disabled = busy;
    } else {
      submissionState.innerHTML = '<button type="button" id="animal-submit" class="app-button is-primary">Rendre mon travail</button>';
    }
    refreshChecklist();
  }

  async function sendCopy() {
    if (busy || !state.pending) return;
    busy = true;
    status.textContent = "Envoi de la copie…";
    renderSubmission();
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: hosted
          ? { "Content-Type": "application/json", apikey: hosted.apiKey }
          : { "Content-Type": "application/json" },
        credentials: hosted ? "omit" : "same-origin",
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify(state.pending),
      });
      if (!response.ok) throw new Error("Submission not accepted");
      const receipt = await response.json();
      if (receipt.attemptId !== state.pending.attemptId || !Number.isInteger(receipt.result?.total)) {
        throw new Error("Invalid receipt");
      }
      state.pending = null;
      state.receipt = receipt;
      persist();
      status.textContent = "";
    } catch {
      status.textContent = "La remise est en attente. Ta copie est conservée sur ce navigateur. Tu peux réessayer l’envoi.";
    } finally {
      busy = false;
      renderSubmission();
      (submissionState.querySelector(".animal-receipt") || submissionState.firstElementChild)?.focus();
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const names = new FormData(form);
    const student = Object.fromEntries(["firstName", "lastName", "className"]
      .map((key) => [key, String(names.get(key)).trim()]));
    for (const [key, value] of Object.entries(student)) {
      if (value) continue;
      form.elements[key].value = "";
      form.elements[key].reportValidity();
      return;
    }
    state.pending = {
      attemptId: globalThis.crypto.randomUUID(),
      student,
      evidence: { files: workspace.inspectFiles(), activity: { ...state.activity } },
    };
    persist();
    dialog.close();
    sendCopy();
  });
  content.querySelector("#animal-cancel").addEventListener("click", () => dialog.close());
  submissionState.addEventListener("click", (event) => {
    if (event.target.closest("#animal-submit")) {
      content.querySelector("#animal-save-notice").hidden = !workspace.hasUnsavedWriterChanges();
      dialog.showModal();
    }
    if (event.target.closest("#animal-retry")) sendCopy();
    if (event.target.closest("#animal-next-copy") && state.receipt) {
      workspace.reset();
      state = newCopy();
      form.reset();
      persist();
      renderSubmission();
      submissionState.firstElementChild.focus();
    }
  });
  window.addEventListener("declic:action", ({ detail }) => {
    if (state.pending || state.receipt) return;
    if (detail.type === "window-open" && detail.app === "browser" && !state.activity.browser) {
      state.activity.browser = true;
      persist();
      refreshChecklist();
    } else if (detail.type === "browser-search" && rubric.animalTerms(detail.query).includes("dog")) {
      state.activity.search = detail.query;
      persist();
    }
    if (workspaceChanges.has(detail.type)) refreshChecklist();
  });
  renderSubmission();
  if (state.pending) status.textContent = "Une copie est en attente d’envoi.";
})();
