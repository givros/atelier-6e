(() => {
  "use strict";

  if (document.documentElement.dataset.mode !== "animal") return;
  const rubric = window.DeclicAnimalRubric;
  const workspace = window.Declic;
  const content = document.getElementById("mission-content");
  const scoreBadge = document.getElementById("mission-count");
  const storageKey = "declic-animal-assessment-v1";
  const hosted = window.DeclicAnimalHosted;
  const endpoint = hosted?.endpoint ?? "/api/animal-assessment/submissions";
  const feedbackConfig = window.DeclicAnimalFeedback;
  const feedbackEndpoint = (hosted?.endpoint ?? "/api/animal-assessment") + "/feedback";
  const requestHeaders = hosted
    ? { "Content-Type": "application/json", apikey: hosted.apiKey }
    : { "Content-Type": "application/json" };
  const credentials = hosted ? "omit" : "same-origin";
  const checks = [
    ["search", "Ouvre le navigateur et recherche une image de chien."],
    ["download", "Enregistre-la dans <b>Téléchargements</b> ou <b>Animal</b>."],
    ["folder", "Crée un dossier <b>Animal</b>."],
    ["rename", "Donne à la photo le nom <b>« Labrador »</b>."],
    ["move", "Place la photo dans <b>Animal</b>."],
    ["title", `Écris le titre <b>«&nbsp;${rubric.requiredTitle}&nbsp;»</b>, <b>centré et en gras</b>.`],
    ["identity", "Renseigne <b>Prénom</b> et <b>Âge</b> sur deux lignes. Précise l’unité de l’âge."],
    ["italic", "Mets le prénom en <b>italique</b>."],
    ["underline", "<b>Souligne le nombre</b> qui indique l’âge."],
    ["image", "Insère la photo téléchargée."],
    ["save", "Enregistre le document dans <b>Animal</b>."],
  ];
  const workspaceChanges = new Set([
    "browser-search", "browser-download", "writer-change", "file-save", "file-rename", "file-move",
    "file-trash", "file-restore", "folder-create", "folder-rename",
  ]);
  let state = load();
  let busy = false;
  let feedbackBusy = false;

  function newCopy() {
    return { activity: {}, pending: null, receipt: null, feedbackDraft: null, feedbackSent: false };
  }

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey));
      if (saved && typeof saved.activity === "object" && saved.activity) {
        return {
          activity: saved.activity,
          pending: saved.pending,
          receipt: saved.receipt,
          feedbackDraft: saved.feedbackDraft ?? null,
          feedbackSent: saved.feedbackSent === true,
        };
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
  scoreBadge.setAttribute("role", "status");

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
    </dialog>
    <dialog class="site-dialog animal-feedback" id="animal-feedback"
      aria-labelledby="animal-feedback-title" aria-describedby="animal-feedback-intro">
      <form id="animal-feedback-form">
        <div class="dialog-title">
          <h2 id="animal-feedback-title" tabindex="-1">Un peu d’aide pour la suite ?</h2>
        </div>
        <p id="animal-feedback-intro">Ta fiche est rendue. Si tu veux, dis à ton professeur ce qui t’aiderait à progresser.</p>
        <fieldset class="animal-feedback-fields">
          <div class="animal-feedback-options">
            <fieldset>
              <legend>Qu’aimerais-tu retravailler ?</legend>
              <div id="animal-feedback-subjects"></div>
            </fieldset>
            <fieldset>
              <legend>Qu’est-ce qui t’aiderait ?</legend>
              <div id="animal-feedback-needs"></div>
            </fieldset>
          </div>
          <label class="animal-feedback-note">Un exemple ou une question précise (facultatif)
            <textarea name="note" rows="2" placeholder="Par exemple, j’aimerais savoir comment apprendre une leçon."></textarea>
          </label>
          <label class="animal-feedback-no-help"><input type="checkbox" name="noHelp">Je n’ai pas besoin d’aide pour le moment.</label>
        </fieldset>
        <p id="animal-feedback-status" role="status"></p>
        <div class="dialog-footer">
          <button type="button" class="header-button" id="animal-skip-feedback">Passer</button>
          <button type="submit" class="app-button is-primary">Envoyer mes réponses</button>
        </div>
      </form>
    </dialog>`;
  const dialog = content.querySelector("#animal-hand-in");
  const form = content.querySelector("#animal-identity");
  const submissionState = content.querySelector("#animal-submission-state");
  const status = content.querySelector("#animal-submit-status");
  const checklistStatus = document.getElementById("mission-status");
  const boxes = Array.from(content.querySelectorAll("[data-animal-check]"));
  const feedbackDialog = content.querySelector("#animal-feedback");
  const feedbackForm = content.querySelector("#animal-feedback-form");
  const feedbackFields = feedbackForm.querySelector(".animal-feedback-fields");
  const feedbackStatus = feedbackForm.querySelector("#animal-feedback-status");
  const feedbackSkip = feedbackForm.querySelector("#animal-skip-feedback");
  const feedbackSend = feedbackForm.querySelector("[type=submit]");
  const { note, noHelp } = feedbackForm.elements;

  if (feedbackConfig) {
    note.maxLength = feedbackConfig.noteLimit;
    for (const group of ["subjects", "needs"]) {
      const options = feedbackForm.querySelector(`#animal-feedback-${group}`);
      for (const value of feedbackConfig[group]) {
        const label = options.appendChild(document.createElement("label"));
        const input = label.appendChild(document.createElement("input"));
        input.type = "checkbox";
        input.name = group;
        input.value = value;
        label.append(value);
      }
    }
  }
  const feedbackChoices = Array.from(feedbackForm.querySelectorAll("input[name=subjects], input[name=needs]"));

  function readFeedback() {
    const formData = new FormData(feedbackForm);
    return noHelp.checked
      ? { subjects: [], needs: [], note: "", noHelp: true }
      : { subjects: formData.getAll("subjects"), needs: formData.getAll("needs"), note: note.value, noHelp: false };
  }

  function updateFeedbackOptions() {
    for (const input of feedbackChoices) {
      if (noHelp.checked) input.checked = false;
      input.disabled = noHelp.checked;
    }
    if (noHelp.checked) note.value = "";
    note.disabled = noHelp.checked;
  }

  function openFeedback() {
    if (!feedbackConfig || !state.receipt || state.feedbackSent || feedbackDialog.open) return;
    const draft = state.feedbackDraft;
    noHelp.checked = draft?.noHelp === true;
    note.value = draft?.note ?? "";
    for (const input of feedbackChoices) input.checked = draft?.[input.name]?.includes(input.value) ?? false;
    updateFeedbackOptions();
    feedbackStatus.textContent = "";
    feedbackDialog.showModal();
    feedbackForm.querySelector("#animal-feedback-title").focus();
  }

  function showScore(total, final = false) {
    const label = final ? "Note finale" : "Note provisoire";
    const text = `${label} · ${total}/20`;
    if (scoreBadge.textContent === text) return;
    scoreBadge.textContent = text;
    scoreBadge.setAttribute("aria-label", `${label}, ${total} sur 20`);
  }

  function refreshChecklist() {
    if (state.receipt) {
      showScore(state.receipt.result.total, true);
      return;
    }
    const evidence = state.pending?.evidence ?? { files: workspace.inspectFiles(), activity: state.activity };
    const draft = state.pending ? null : workspace.inspectWriterDraft();
    const { checks, total } = rubric.progress(evidence, draft);
    const pendingVersion = state.pending ? state.pending.rubricVersion ?? 1 : rubric.version;
    showScore(pendingVersion === rubric.version ? total : rubric.score(evidence, pendingVersion).total);
    let updated = false;
    let count = 0;
    for (const box of boxes) {
      const checked = checks[box.value];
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
      const feedbackAction = !feedbackConfig ? "" : state.feedbackSent
        ? '<p class="animal-feedback-confirmation" role="status" tabindex="-1">Tes réponses ont été envoyées à ton professeur.</p>'
        : '<button type="button" id="animal-open-feedback" class="app-button">Dire où j’ai besoin d’aide</button>';
      submissionState.innerHTML = `<div class="animal-receipt" tabindex="-1"><strong>Copie rendue</strong><span>Note enregistrée dans l’espace professeur.</span></div>
        <div class="animal-receipt-actions">${feedbackAction}<button type="button" id="animal-next-copy" class="app-button">Nouvelle copie</button></div>`;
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
        headers: requestHeaders,
        credentials,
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
      openFeedback();
    }
  }

  feedbackForm.addEventListener("input", () => {
    updateFeedbackOptions();
    state.feedbackDraft = readFeedback();
    feedbackStatus.textContent = "";
    persist();
  });
  feedbackForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (feedbackBusy || !state.receipt || state.feedbackSent) return;
    const feedback = readFeedback();
    feedback.note = feedback.note.trim();
    if (!feedback.noHelp && !feedback.subjects.length && !feedback.needs.length && !feedback.note) {
      feedbackStatus.textContent = "Choisis une réponse ou clique sur « Passer ».";
      feedbackChoices[0]?.focus();
      return;
    }
    feedbackBusy = feedbackFields.disabled = feedbackSkip.disabled = feedbackSend.disabled = true;
    feedbackStatus.textContent = "Envoi de tes réponses…";
    try {
      const response = await fetch(feedbackEndpoint, {
        method: "POST",
        headers: requestHeaders,
        credentials,
        signal: AbortSignal.timeout(10000),
        body: JSON.stringify({ attemptId: state.receipt.attemptId, feedback }),
      });
      if (!response.ok || (await response.json()).ok !== true) throw new Error("Feedback not accepted");
      state.feedbackSent = true;
      state.feedbackDraft = null;
      persist();
      renderSubmission();
      feedbackDialog.close();
    } catch {
      feedbackStatus.textContent = "Tes réponses sont conservées ici. Tu peux réessayer l’envoi.";
    } finally {
      feedbackBusy = feedbackFields.disabled = feedbackSkip.disabled = feedbackSend.disabled = false;
      if (feedbackDialog.open) feedbackSend.focus();
    }
  });
  feedbackSkip.addEventListener("click", () => feedbackDialog.close());
  feedbackDialog.addEventListener("cancel", (event) => {
    if (feedbackBusy) event.preventDefault();
  });
  feedbackDialog.addEventListener("close", () => {
    submissionState.querySelector(".animal-feedback-confirmation, #animal-open-feedback")?.focus();
  });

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
      rubricVersion: rubric.version,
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
    if (event.target.closest("#animal-open-feedback")) openFeedback();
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
