(() => {
  "use strict";

  const blockTags = new Set(["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "LI"]);
  const discardedTags = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "TEMPLATE"]);
  const markTags = { bold: "strong", italic: "em", underline: "u" };
  const shortcuts = { b: "bold", i: "italic", u: "underline", e: "center" };
  const alignments = { left: "justifyLeft", center: "justifyCenter", right: "justifyRight", justify: "justifyFull" };
  const typefaces = ["Arial", "Verdana", "Georgia", "Times New Roman", "Courier New"];
  const sizes = [
    ["8", "10px", "x-small"], ["10", "13px", "small"], ["12", "16px", "medium"],
    ["14", "18px", "large"], ["18", "24px", "x-large"], ["24", "32px", "xx-large"], ["36", "48px", "xxx-large"],
  ];
  const textColors = [
    ["Noir", "#000000", "black", "rgb(0,0,0)"],
    ["Rouge", "#ff0000", "red", "rgb(255,0,0)"],
    ["Bleu", "#0000ff", "blue", "rgb(0,0,255)"],
    ["Vert", "#008000", "green", "rgb(0,128,0)"],
    ["Violet", "#800080", "purple", "rgb(128,0,128)"],
  ];
  const maxTableColumns = 8;
  const maxTableRows = 12;

  function alignmentValue(value) {
    const align = value?.toLowerCase().replace(/^-(?:webkit|moz)-/, "");
    return Object.hasOwn(alignments, align) ? align : "";
  }

  function fontValue(value) {
    const family = value?.replace(/["']/g, "").trim().toLowerCase();
    return typefaces.find((option) => option.toLowerCase() === family) || "";
  }

  function sizeValue(value) {
    const size = value?.trim().toLowerCase().replace(/^-webkit-/, "");
    const index = sizes.findIndex(([pt, px, keyword], position) =>
      size === String(position + 1) || size === `${pt}pt` || size === px || size === keyword);
    return index < 0 ? "" : String(index + 1);
  }

  function colorValue(value) {
    const color = value?.toLowerCase().replace(/\s+/g, "");
    return textColors.find(([, hex, name, rgb]) => color === hex || color === name || color === rgb)?.[1] || "";
  }

  function pageBreakMarker(doc) {
    const marker = doc.createElement("hr");
    marker.dataset.pageBreak = "true";
    return marker;
  }

  function normalizeDocument(source, resolveImage, includeImageSources) {
    const doc = source.ownerDocument;
    const documentBody = doc.createElement("div");

    function normalizeInto(input, output, formatting) {
      let paragraph = null;

      function currentParagraph(align) {
        if (!paragraph) {
          paragraph = output.appendChild(doc.createElement("p"));
          if (align && align !== "left") paragraph.style.textAlign = align;
        }
        return paragraph;
      }

      function addText(text, context) {
        if (!text) return;
        let target = currentParagraph(context.align);
        for (const [mark, tag] of Object.entries(markTags)) {
          if (!context[mark]) continue;
          const last = target.lastElementChild;
          target = last && last === target.lastChild && last.localName === tag
            ? last
            : target.appendChild(doc.createElement(tag));
        }
        if (context.family || context.size || context.color) {
          const span = doc.createElement("span");
          if (context.family) span.style.fontFamily = context.family;
          if (context.size) span.style.fontSize = `${sizes[Number(context.size) - 1][0]}pt`;
          if (context.color) span.style.color = context.color;
          const previous = target.lastChild;
          target = previous?.localName === "span" && previous.style.cssText === span.style.cssText
            ? previous : target.appendChild(span);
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
        if (tagName === "HR") {
          if (node.dataset.pageBreak === "true") output.append(pageBreakMarker(doc));
          paragraph = null;
          return;
        }
        if (tagName === "TABLE") {
          const table = output.appendChild(doc.createElement("table"));
          const body = table.createTBody();
          for (const row of node.rows) {
            const nextRow = body.insertRow();
            for (const cell of row.cells) {
              const nextCell = nextRow.insertCell();
              const align = alignmentValue(cell.style.textAlign || cell.getAttribute("align")) || context.align;
              normalizeInto(cell, nextCell, { ...context, align });
              if (!nextCell.hasChildNodes()) nextCell.append(doc.createElement("br"));
            }
          }
          paragraph = null;
          return;
        }
        if (tagName === "BR") {
          currentParagraph(context.align).append(doc.createElement("br"));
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
          currentParagraph(context.align).append(image);
          return;
        }

        const isParagraph = blockTags.has(tagName);
        const alignment = isParagraph ? alignmentValue(style.textAlign || node.getAttribute("align")) : "";
        const weight = style.fontWeight;
        const formatting = {
          align: alignment || context.align,
          family: fontValue(style.fontFamily || node.getAttribute("face")) || context.family,
          size: sizeValue(style.fontSize || node.getAttribute("size")) || context.size,
          color: colorValue(style.color || node.getAttribute("color")) || context.color,
          bold: weight ? weight === "bold" || weight === "bolder" || Number(weight) >= 600
            : context.bold || tagName === "B" || tagName === "STRONG",
          italic: style.fontStyle ? /^(italic|oblique)/.test(style.fontStyle)
            : context.italic || tagName === "I" || tagName === "EM",
          underline: context.underline || tagName === "U" ||
            /\bunderline\b/.test(style.textDecorationLine || style.textDecoration),
        };
        if (isParagraph) paragraph = null;
        const paragraphCount = output.childElementCount;
        for (const child of node.childNodes) walk(child, formatting);
        if (!isParagraph) return;
        if (output.childElementCount === paragraphCount) {
          currentParagraph(formatting.align).append(doc.createElement("br"));
        }
        paragraph = null;
      }

      for (const child of input.childNodes) walk(child, formatting);
    }

    normalizeInto(source, documentBody, {});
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
    const alignButton = (command, label, tooltip) => `
      <button type="button" class="app-button writer-format writer-align" data-writer-command="${command}"
        aria-pressed="false" title="${tooltip}">${label}</button>`;
    body.innerHTML = `
      <div class="app-toolbar writer-toolbar">
        <div class="writer-toolbar-group" role="group" aria-label="Fichier">
          ${fileButton("new", "Nouveau", "plus")}
          ${fileButton("save", "Enregistrer", "save", true)}
          ${fileButton("save-as", "Enregistrer sous", "file")}
        </div>
        <div class="writer-toolbar-group" role="group" aria-label="Historique">
          ${fileButton("undo", "Annuler", "undo")}
          ${fileButton("redo", "Rétablir", "redo")}
        </div>
        <div class="writer-toolbar-group" role="group" aria-label="Caractères">
          <label>Police <select data-writer-option="fontName">
            ${typefaces.map((name) => `<option>${name}</option>`).join("")}
          </select></label>
          <label>Taille <select data-writer-option="fontSize">
            ${sizes.map(([pt], index) => `<option value="${index + 1}"${index === 2 ? " selected" : ""}>${pt} pt</option>`).join("")}
          </select></label>
          <label>Couleur <select data-writer-option="foreColor" aria-label="Couleur du texte">
            ${textColors.map(([label, color]) => `<option value="${color}">${label}</option>`).join("")}
          </select></label>
          ${formatButton("bold", "Gras", "Gras (Ctrl ou ⌘ + B)")}
          ${formatButton("italic", "Italique", "Italique (Ctrl ou ⌘ + I)")}
          ${formatButton("underline", "Souligner", "Souligner (Ctrl ou ⌘ + U)")}
        </div>
        <div class="writer-toolbar-group" role="group" aria-label="Alignement">
          ${alignButton("left", "Gauche", "Aligner à gauche")}
          ${alignButton("center", "Centrer", "Centrer le paragraphe (Ctrl ou ⌘ + E)")}
          ${alignButton("right", "Droite", "Aligner à droite")}
          ${alignButton("justify", "Justifier", "Justifier le paragraphe")}
        </div>
        <div class="writer-toolbar-group" role="group" aria-label="Insertion">
          ${fileButton("image", "Insérer une image", "image")}
          ${fileButton("table", "Tableau", "grid")}
          ${fileButton("page-break", "Saut de page", "file")}
        </div>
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
    const fontControl = toolbar.querySelector('[data-writer-option="fontName"]');
    const sizeControl = toolbar.querySelector('[data-writer-option="fontSize"]');
    const colorControl = toolbar.querySelector('[data-writer-option="foreColor"]');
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
      const range = selectionRange();
      if (!range) return;
      const anchor = range.startContainer;
      const element = anchor.nodeType === 1 ? anchor : anchor.parentElement;
      const caretAlign = alignmentValue(doc.defaultView.getComputedStyle(element).textAlign) || "left";
      for (const button of controls) {
        const action = button.dataset.writerCommand;
        const alignment = alignments[action];
        const active = alignment && range.collapsed ? caretAlign === action : doc.queryCommandState?.(alignment || action);
        button.setAttribute("aria-pressed", String(Boolean(active)));
      }
      fontControl.value = fontValue(doc.queryCommandValue?.("fontName")) || "Arial";
      sizeControl.value = sizeValue(doc.queryCommandValue?.("fontSize")) || "3";
      colorControl.value = colorValue(doc.queryCommandValue?.("foreColor")) || "#000000";
    }

    function commit() {
      rememberSelection();
      const html = normalizeDocument(page, resolveImage, false);
      if (html !== draft.html) updateStatus(api.update(html));
      updateFormatButtons();
    }

    function applyFormat(command, value = null) {
      if (doc.activeElement === page) rememberSelection();
      const range = restoreSelection();
      doc.execCommand?.("styleWithCSS", false, false);
      const alignment = alignments[command];
      const applied = doc.execCommand?.(alignment || command, false, value);
      if (alignment && !applied) {
        for (const block of page.children) {
          if (blockTags.has(block.tagName) && range.intersectsNode(block)) block.style.textAlign = command;
        }
      }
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

    function elementAt(range) {
      const { startContainer } = range;
      return startContainer.nodeType === 1 ? startContainer : startContainer.parentElement;
    }

    function selectRange(range) {
      const selection = doc.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    }

    function focusContent(target, end = false) {
      const range = doc.createRange();
      range.selectNodeContents(target);
      range.collapse(!end);
      selectRange(range);
      rememberSelection();
      target.scrollIntoView({ block: "nearest" });
    }

    function insertStructure(block, selector) {
      const range = restoreSelection();
      const enclosingTable = elementAt(range).closest("table");
      if (enclosingTable && page.contains(enclosingTable)) {
        range.setStartAfter(enclosingTable);
        range.collapse(true);
        selectRange(range);
      }
      const tail = doc.createElement("p");
      tail.append(doc.createElement("br"));
      const existing = new Set(page.querySelectorAll(selector));
      let inserted = block;
      if (doc.execCommand?.("insertHTML", false, block.outerHTML + tail.outerHTML)) {
        inserted = Array.from(page.querySelectorAll(selector)).find((candidate) => !existing.has(candidate));
        if (!inserted) return;
      } else {
        const content = doc.createDocumentFragment();
        content.append(block, tail);
        range.deleteContents();
        range.insertNode(content);
      }
      if (!blockTags.has(inserted.nextElementSibling?.tagName)) inserted.after(tail);
      focusContent(inserted.querySelector("td") || inserted.nextElementSibling);
      commit();
    }

    function insertPageBreak() {
      insertStructure(pageBreakMarker(doc), 'hr[data-page-break="true"]');
    }

    function openTablePicker() {
      rememberSelection();
      if (body.querySelector(".writer-table-dialog")) return;
      const dialog = doc.createElement("dialog");
      dialog.className = "writer-table-dialog";
      dialog.setAttribute("aria-labelledby", "writer-table-title");
      dialog.innerHTML = `
        <form>
          <h3 id="writer-table-title">Insérer un tableau</h3>
          <div class="writer-table-dimensions">
            <label>Colonnes<input type="number" name="columns" min="1" max="${maxTableColumns}" required></label>
            <label>Lignes<input type="number" name="rows" min="1" max="${maxTableRows}" required></label>
          </div>
          <div class="writer-image-actions">
            <button type="button" class="app-button writer-table-cancel">Annuler</button>
            <button type="submit" class="app-button is-primary">Insérer</button>
          </div>
        </form>`;
      const form = dialog.querySelector("form");
      const dismiss = () => {
        dialog.remove();
        toolbar.querySelector('[data-writer-command="table"]').focus({ preventScroll: true });
      };
      dialog.querySelector(".writer-table-cancel").addEventListener("click", dismiss);
      dialog.addEventListener("cancel", (event) => {
        event.preventDefault();
        dismiss();
      });
      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const columns = form.elements.columns.valueAsNumber;
        const rows = form.elements.rows.valueAsNumber;
        const table = doc.createElement("table");
        const tableBody = table.createTBody();
        for (let index = 0; index < rows; index++) {
          const row = tableBody.insertRow();
          for (let column = 0; column < columns; column++) row.insertCell().append(doc.createElement("br"));
        }
        dialog.remove();
        insertStructure(table, "table");
      });
      body.append(dialog);
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
      form.elements.columns.focus();
    }

    function navigateTable(event) {
      const range = selectionRange();
      const cell = range && elementAt(range).closest("td");
      if (!cell) return;
      const table = cell.closest("table");
      const cells = Array.from(table.rows).flatMap((row) => Array.from(row.cells));
      const direction = event.shiftKey ? -1 : 1;
      const next = cells[cells.indexOf(cell) + direction] ||
        (event.shiftKey ? table.previousElementSibling : table.nextElementSibling);
      if (!next || next.matches("hr, table")) return;
      event.preventDefault();
      focusContent(next, event.shiftKey);
    }

    function openImagePicker() {
      rememberSelection();
      if (body.querySelector(".writer-image-dialog")) return;
      const dialog = doc.createElement("dialog");
      dialog.className = "writer-image-dialog";
      dialog.setAttribute("aria-labelledby", "writer-image-title");
      dialog.innerHTML = `
        <h3 id="writer-image-title">Insérer une image</h3>
        <div class="writer-image-explorer">
          <nav class="writer-image-places" aria-label="Emplacements"></nav>
          <div class="writer-image-contents">
            <div class="writer-image-path">
              <button type="button" class="app-button writer-image-up" aria-label="Dossier parent" title="Dossier parent">${icon("up")}</button>
              <nav class="writer-image-breadcrumb" aria-label="Chemin du dossier"></nav>
            </div>
            <div class="writer-image-list" role="group" aria-label="Contenu du dossier" tabindex="-1"></div>
          </div>
        </div>
        <div class="writer-image-actions">
          <button type="button" class="app-button writer-image-cancel">Annuler</button>
          <button type="button" class="app-button is-primary writer-image-insert" disabled>Insérer</button>
        </div>`;
      const places = dialog.querySelector(".writer-image-places");
      const breadcrumb = dialog.querySelector(".writer-image-breadcrumb");
      const up = dialog.querySelector(".writer-image-up");
      const list = dialog.querySelector(".writer-image-list");
      const cancel = dialog.querySelector(".writer-image-cancel");
      const insert = dialog.querySelector(".writer-image-insert");
      let selected = null;
      let parentId = null;

      function insertSelection() {
        if (!selected) return;
        dialog.remove();
        insertImage(selected);
      }

      function folderButton(entry, kind, current) {
        const button = doc.createElement("button");
        button.type = "button";
        button.className = `writer-image-${kind}`;
        if (kind === "location") button.dataset.writerLocationId = entry.id;
        if (kind === "folder") button.dataset.writerFolderId = entry.id;
        if (current) button.setAttribute("aria-current", "location");
        if (kind !== "crumb") button.innerHTML = icon("folder");
        button.append(entry.name);
        button.addEventListener("click", () => navigate(entry.id, true));
        return button;
      }

      function imageButton(choice) {
        const button = doc.createElement("button");
        button.type = "button";
        button.className = "writer-image-choice";
        button.dataset.writerImageId = choice.id;
        button.setAttribute("aria-pressed", "false");
        const thumbnail = doc.createElement("img");
        thumbnail.src = choice.src;
        thumbnail.alt = "";
        const name = doc.createElement("span");
        name.textContent = choice.name;
        button.append(thumbnail, name);
        button.addEventListener("click", (event) => {
          const confirmChoice = event.detail === 0 || (event.detail === 2 && selected === choice);
          list.querySelector('[aria-pressed="true"]')?.setAttribute("aria-pressed", "false");
          button.setAttribute("aria-pressed", "true");
          selected = choice;
          insert.disabled = false;
          if (confirmChoice) insertSelection();
        });
        return button;
      }

      function navigate(folderId, focusContents = false) {
        const folder = api.imageFolder(folderId);
        selected = null;
        insert.disabled = true;
        parentId = folder.breadcrumbs.at(-2)?.id || null;
        up.disabled = !parentId;
        places.replaceChildren(...folder.locations.map((entry) => folderButton(entry, "location", entry.id === folder.id)));
        breadcrumb.replaceChildren(...folder.breadcrumbs.map((entry) => folderButton(entry, "crumb", entry.id === folder.id)));
        list.setAttribute("aria-label", `Contenu du dossier ${folder.breadcrumbs.at(-1).name}`);
        list.replaceChildren(...folder.folders.map((entry) => folderButton(entry, "folder")), ...folder.images.map(imageButton));
        if (!folder.images.length) {
          const empty = doc.createElement("p");
          empty.textContent = "Aucune image dans ce dossier.";
          list.append(empty);
        }
        if (focusContents) list.focus({ preventScroll: true });
      }

      function cancelPicker() {
        dialog.remove();
        toolbar.querySelector('[data-writer-command="image"]').focus({ preventScroll: true });
      }

      up.addEventListener("click", () => { if (parentId) navigate(parentId, true); });
      insert.addEventListener("click", insertSelection);
      cancel.addEventListener("click", cancelPicker);
      dialog.addEventListener("cancel", (event) => {
        event.preventDefault();
        cancelPicker();
      });
      navigate();
      body.append(dialog);
      if (typeof dialog.showModal === "function") dialog.showModal();
      else dialog.setAttribute("open", "");
      places.querySelector("button").focus();
    }

    function save(saveAs) {
      commit();
      updateStatus(api.save(saveAs));
    }

    toolbar.addEventListener("mousedown", (event) => {
      const button = event.target.closest("[data-writer-command]");
      if (!button && !event.target.closest("select")) return;
      rememberSelection();
      if (button) event.preventDefault();
    });
    toolbar.addEventListener("change", (event) => {
      const option = event.target.dataset.writerOption;
      if (option) applyFormat(option, event.target.value);
    });
    toolbar.addEventListener("click", (event) => {
      const command = event.target.closest("[data-writer-command]")?.dataset.writerCommand;
      if (command === "new") api.newDocument();
      if (command === "save") save(false);
      if (command === "save-as") save(true);
      if (command === "image") openImagePicker();
      if (command === "table") openTablePicker();
      if (command === "page-break") insertPageBreak();
      if (Object.hasOwn(markTags, command) || Object.hasOwn(alignments, command) || command === "undo" || command === "redo") {
        applyFormat(command);
      }
    });
    body.onkeydown = (event) => {
      if (event.key === "Tab" && event.target === page && !event.ctrlKey && !event.metaKey && !event.altKey) {
        navigateTable(event);
      }
      if ((!event.ctrlKey && !event.metaKey) || event.altKey || event.isComposing ||
          event.target.closest(".file-dialog, .writer-image-dialog, .writer-table-dialog")) return;
      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        save(event.shiftKey);
      } else if (key === "enter") {
        event.preventDefault();
        insertPageBreak();
      } else if (shortcuts[key]) {
        event.preventDefault();
        rememberSelection();
        applyFormat(shortcuts[key]);
      }
    };
    page.addEventListener("focus", () => {
      doc.execCommand?.("defaultParagraphSeparator", false, "p");
      doc.defaultView.requestAnimationFrame(() => {
        if (doc.activeElement === page) updateFormatButtons();
      });
    });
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
