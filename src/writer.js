(() => {
  "use strict";

  const blockTags = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "LI"]);
  const discardedTags = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "TEMPLATE"]);
  const markTags = { bold: "strong", italic: "em", underline: "u" };
  const shortcuts = { b: "bold", i: "italic", u: "underline" };

  function normalizeDocument(source, resolveImage, includeImageSources) {
    const doc = source.ownerDocument;
    const documentBody = doc.createElement("div");
    let paragraph = null;

    function currentParagraph(center) {
      if (!paragraph) {
        paragraph = documentBody.appendChild(doc.createElement("p"));
        if (center) paragraph.style.textAlign = "center";
      }
      return paragraph;
    }

    function addText(text, context) {
      if (!text) return;
      let target = currentParagraph(context.center);
      for (const [mark, tag] of Object.entries(markTags)) {
        if (!context[mark]) continue;
        const last = target.lastElementChild;
        target = last && last === target.lastChild && last.localName === tag
          ? last
          : target.appendChild(doc.createElement(tag));
      }
      target.append(doc.createTextNode(text));
    }

    function walk(node, context) {
      if (node.nodeType === 3) {
        addText(node.data, context);
        return;
      }
      if (node.nodeType !== 1 || discardedTags.has(node.tagName)) return;
      const { tagName } = node;
      const style = node.style || {};
      if (tagName === "BR") {
        currentParagraph(context.center).append(doc.createElement("br"));
        return;
      }
      if (tagName === "IMG") {
        const id = node.dataset.imageId;
        const asset = id && resolveImage(id);
        if (!asset?.src) return;
        const image = doc.createElement("img");
        image.dataset.imageId = id;
        image.alt = asset.alt || node.alt || "Image insérée";
        if (includeImageSources) image.src = asset.src;
        currentParagraph(context.center).append(image);
        return;
      }

      const isParagraph = blockTags.has(tagName);
      const alignment = isParagraph ? style.textAlign || node.getAttribute("align") : null;
      const weight = style.fontWeight;
      const formatting = {
        center: alignment ? alignment.toLowerCase() === "center" : context.center,
        bold: weight ? weight === "bold" || weight === "bolder" || Number(weight) >= 600
          : context.bold || tagName === "B" || tagName === "STRONG",
        italic: style.fontStyle ? /^(italic|oblique)/.test(style.fontStyle)
          : context.italic || tagName === "I" || tagName === "EM",
        underline: context.underline || tagName === "U" ||
          /\bunderline\b/.test(style.textDecorationLine || style.textDecoration),
      };
      if (isParagraph) paragraph = null;
      const paragraphCount = documentBody.childElementCount;
      for (const child of node.childNodes) walk(child, formatting);
      if (!isParagraph) return;
      if (documentBody.childElementCount === paragraphCount) {
        currentParagraph(formatting.center).append(doc.createElement("br"));
      }
      paragraph = null;
    }

    for (const child of source.childNodes) walk(child, {});
    const onlyParagraph = documentBody.firstElementChild;
    if (documentBody.childElementCount === 1 && !onlyParagraph.hasAttribute("style") &&
        onlyParagraph.innerHTML === "<br>") return "";
    return documentBody.innerHTML;
  }

  function render(body, api) {
    const doc = body.ownerDocument;
    const icon = (name) => api.icon?.(name, 16) || "";
    const resolveImage = (id) => api.resolveEmbedded?.(id) || api.resolveImage?.(id) ||
      api.imageChoices().find((item) => item.id === id);
    const fileButton = (command, label, glyph, primary = false) => `
      <button type="button" class="app-button${primary ? " is-primary" : ""}" data-writer-command="${command}">
        ${icon(glyph)}<span>${label}</span>
      </button>`;
    const formatButton = (command, label, tooltip) => `
      <button type="button" class="app-button writer-format" data-writer-command="${command}"
        aria-pressed="false" title="${tooltip || label}">${label}</button>`;
    body.innerHTML = `
      <div class="app-toolbar writer-toolbar">
        <div class="writer-toolbar-group" role="group" aria-label="Fichier">
          ${fileButton("new", "Nouveau", "plus")}
          ${fileButton("save", "Enregistrer", "save", true)}
          ${fileButton("save-as", "Enregistrer sous", "file")}
        </div>
        <div class="writer-toolbar-group" role="group" aria-label="Mise en forme">
          ${formatButton("bold", "Gras", "Gras (Ctrl ou ⌘ + B)")}
          ${formatButton("italic", "Italique", "Italique (Ctrl ou ⌘ + I)")}
          ${formatButton("underline", "Souligner", "Souligner (Ctrl ou ⌘ + U)")}
          ${formatButton("center", "Centrer")}
        </div>
        ${fileButton("image", "Insérer une image", "image")}
      </div>
      <div class="writer-layout">
        <div class="writer-scroll">
          <div class="writer-page" contenteditable="true" role="textbox"
            aria-label="Contenu du document" aria-multiline="true"
            spellcheck="false"></div>
        </div>
        <div class="app-status writer-status" role="status"></div>
      </div>`;

    const toolbar = body.querySelector(".writer-toolbar");
    const page = body.querySelector(".writer-page");
    const status = body.querySelector(".writer-status");
    const controls = Array.from(toolbar.querySelectorAll(".writer-format"));
    let storedRange = null;
    let draft = api.draft;
    const initial = doc.createElement("template");
    initial.innerHTML = draft.html || "";
    page.innerHTML = normalizeDocument(initial.content, resolveImage, true) || "<p><br></p>";

    function updateStatus(next) {
      if (next && typeof next === "object" && "html" in next) draft = next;
      const label = draft.location || "Nouveau document";
      const text = draft.dirty ? `${label} · Modifications à enregistrer` : label;
      if (status.textContent !== text) status.textContent = text;
    }

    function isInside(range) {
      return range && page.contains(range.startContainer) && page.contains(range.endContainer);
    }

    function selectionRange() {
      const selection = doc.getSelection();
      const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
      return isInside(range) ? range : null;
    }

    function rememberSelection() {
      const range = selectionRange();
      if (range) storedRange = range.cloneRange();
    }

    function restoreSelection() {
      const remembered = isInside(storedRange) ? storedRange.cloneRange() : null;
      page.focus({ preventScroll: true });
      const range = remembered || doc.createRange();
      if (!remembered) {
        const lastParagraph = page.lastElementChild || page;
        range.selectNodeContents(lastParagraph);
        range.collapse(false);
      }
      const selection = doc.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      return range;
    }

    function updateFormatButtons() {
      if (!selectionRange() || typeof doc.queryCommandState !== "function") return;
      for (const button of controls) {
        const command = button.dataset.writerCommand === "center" ? "justifyCenter" : button.dataset.writerCommand;
        button.setAttribute("aria-pressed", String(doc.queryCommandState(command)));
      }
    }

    function commit() {
      rememberSelection();
      const html = normalizeDocument(page, resolveImage, false);
      if (html !== draft.html) updateStatus(api.update(html));
      updateFormatButtons();
    }

    function applyFormat(command) {
      restoreSelection();
      if (typeof doc.execCommand !== "function") return;
      const operation = command === "center"
        ? (doc.queryCommandState("justifyCenter") ? "justifyLeft" : "justifyCenter")
        : command;
      doc.execCommand("styleWithCSS", false, false);
      doc.execCommand(operation, false);
      commit();
    }

    function insertAtSelection(node, range) {
      const last = node.lastChild || node;
      range.deleteContents();
      range.insertNode(node);
      range.setStartAfter(last);
      range.collapse(true);
      const selection = doc.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      commit();
    }

    function insertPlainText(text) {
      if (!text) return;
      rememberSelection();
      const range = restoreSelection();
      if (doc.execCommand?.("insertText", false, text)) {
        commit();
        return;
      }
      const content = doc.createDocumentFragment();
      for (const [index, line] of text.split(/\r\n?|\n/).entries()) {
        if (index) content.append(doc.createElement("br"));
        if (line) content.append(doc.createTextNode(line));
      }
      insertAtSelection(content, range);
    }

    function insertImage(choice) {
      const range = restoreSelection();
      const image = doc.createElement("img");
      image.dataset.imageId = choice.id;
      image.src = choice.src;
      image.alt = choice.alt || choice.name || "Image insérée";
      if (doc.execCommand?.("insertHTML", false, image.outerHTML)) {
        commit();
        return;
      }
      insertAtSelection(image, range);
    }

    function openImagePicker() {
      rememberSelection();
      if (body.querySelector(".writer-image-dialog")) return;
      const dialog = doc.createElement("dialog");
      dialog.className = "writer-image-dialog";
      dialog.setAttribute("aria-labelledby", "writer-image-title");
      dialog.innerHTML = `
        <h3 id="writer-image-title">Insérer une image</h3>
        <div class="writer-image-list"></div>
        <div class="writer-image-actions">
          <button type="button" class="app-button writer-image-cancel">Annuler</button>
        </div>`;
      const list = dialog.querySelector(".writer-image-list");
      const cancel = dialog.querySelector(".writer-image-cancel");
      const choices = api.imageChoices();

      function dismiss() {
        dialog.remove();
      }

      for (const choice of choices) {
        const button = doc.createElement("button");
        button.type = "button";
        button.className = "writer-image-choice";
        button.dataset.writerImageId = choice.id;
        const thumbnail = doc.createElement("img");
        thumbnail.src = choice.src;
        thumbnail.alt = "";
        const label = doc.createElement("span");
        const name = doc.createElement("strong");
        name.textContent = choice.name;
        const location = doc.createElement("small");
        location.textContent = choice.location;
        label.append(name, location);
        button.append(thumbnail, label);
        button.addEventListener("click", () => {
          dismiss();
          insertImage(choice);
        });
        list.append(button);
      }
      if (!choices.length) {
        const empty = doc.createElement("p");
        empty.textContent = "Enregistre une photo dans tes fichiers, puis reviens ici pour l’insérer.";
        list.append(empty);
      }
      function cancelPicker() {
        dismiss();
        toolbar.querySelector('[data-writer-command="image"]').focus({ preventScroll: true });
      }
      cancel.addEventListener("click", cancelPicker);
      dialog.addEventListener("cancel", (event) => {
        event.preventDefault();
        cancelPicker();
      });
      body.append(dialog);
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
      (list.querySelector("button") || cancel).focus();
    }

    function save(saveAs) {
      commit();
      updateStatus(api.save(saveAs));
    }

    toolbar.addEventListener("mousedown", (event) => {
      if (!event.target.closest("[data-writer-command]")) return;
      rememberSelection();
      event.preventDefault();
    });
    toolbar.addEventListener("click", (event) => {
      const command = event.target.closest("[data-writer-command]")?.dataset.writerCommand;
      if (command === "new") api.newDocument();
      if (command === "save") save(false);
      if (command === "save-as") save(true);
      if (command === "image") openImagePicker();
      if (command === "bold" || command === "italic" || command === "underline" || command === "center") {
        applyFormat(command);
      }
    });
    body.onkeydown = (event) => {
      if ((!event.ctrlKey && !event.metaKey) || event.altKey || event.isComposing ||
          event.target.closest(".file-dialog, .writer-image-dialog")) return;
      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        save(event.shiftKey);
      } else if (shortcuts[key]) {
        event.preventDefault();
        rememberSelection();
        applyFormat(shortcuts[key]);
      }
    };
    page.addEventListener("focus", () => doc.execCommand?.("defaultParagraphSeparator", false, "p"));
    page.addEventListener("input", commit);
    page.addEventListener("blur", rememberSelection);
    for (const eventName of ["pointerup", "keyup"]) {
      page.addEventListener(eventName, () => {
        rememberSelection();
        updateFormatButtons();
      });
    }
    page.addEventListener("paste", (event) => {
      event.preventDefault();
      insertPlainText(event.clipboardData?.getData("text/plain"));
    });
    page.addEventListener("drop", (event) => {
      event.preventDefault();
      const range = doc.caretRangeFromPoint?.(event.clientX, event.clientY);
      if (isInside(range)) {
        const selection = doc.getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
      }
      insertPlainText(event.dataTransfer?.getData("text/plain"));
    });
    updateStatus(draft);
    return { updateStatus };
  }

  window.DeclicWriter = { render };
})();
