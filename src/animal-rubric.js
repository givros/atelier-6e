(() => {
  "use strict";

  const version = 5;
  const requiredTitle = "La fiche de mon chien";
  const requiredTitles = Object.freeze({ dog: requiredTitle, cat: "La fiche de mon chat" });
  const animalNames = { dog: "chien", cat: "chat" };
  const photoNames = { dog: /^labrador\.jpe?g$/i, cat: /^chat\.jpe?g$/i };
  const tableLabels = ["nourriture", "jouets", "couleur"];
  const browserCriteria = [
    ["browser", "Ouvrir le navigateur", 1],
    ["search", "Rechercher une image de chien", 2],
  ];
  const photoCriteria = {
    1: [
      ["download", "Télécharger une image de chien", 2],
      ["downloads", "Ranger l’image dans Téléchargements", 2],
    ],
    2: [
      ["download", "Télécharger une image de chien", 1],
      ["downloads", "Ranger la photo dans Téléchargements", 1],
      ["rename", "Renommer la photo Labrador", 1],
      ["move", "Déplacer la photo dans Animal", 1],
    ],
    3: [
      ["download", "Télécharger une image de chien", 1],
      ["downloads", "Enregistrer la photo dans Téléchargements ou Animal", 1],
      ["rename", "Nommer la photo Labrador", 1],
      ["move", "Placer la photo dans Animal", 1],
    ],
  };
  const documentCriteria = [
    ["folder", "Créer le dossier Animal", 2],
    ["document", "Enregistrer le document, puis le ranger dans Animal", 2],
    ["content", "Écrire le prénom et l’âge du chien", 2],
    ["image", "Insérer la photo téléchargée", 2],
    ["bold", "Mettre le titre en gras", 1],
    ["center", "Centrer le titre", 1],
    ["underline", "Souligner l’âge", 2],
    ["italic", "Mettre le prénom en italique", 1],
  ];
  const pairCriteria = [
    ["folder", "Créer le dossier Animal", 1],
    ["save", "Enregistrer la fiche dans Animal", 1],
    ["break", "Insérer un saut de page", 1],
    ...Object.entries(animalNames).flatMap(([animal, label]) => [
      [`${animal}Search`, `Rechercher une photo de ${label}`, 1],
      [`${animal}Download`, `Télécharger une photo de ${label}`, 1],
      [`${animal}File`, `Nommer la photo de ${label} et la ranger dans Animal`, 1],
      [`${animal}Title`, `Écrire le titre du ${label} en gras et le centrer`, 1],
      [`${animal}Name`, `Écrire le prénom du ${label} en italique`, 1],
      [`${animal}Age`, `Indiquer l’âge du ${label} avec le nombre souligné`, 1],
      [`${animal}Image`, `Insérer la photo du ${label} sur sa page`, 1],
      [`${animal}Table`, `Compléter le tableau du ${label}`, 1],
    ]),
    ["catRed", "Mettre le mot chat en rouge dans le titre", 1],
  ];
  const nameLabel = /^\s*(?:pr[ée]nom|nom)\s*(?:[:=]|$)/iu;
  const ageLabel = /^\s*[âa]ge(?:\s*[:=]|\s+\d|\s*$)/iu;
  const namePattern = /(?:^\s*(?:pr[ée]nom|nom)(?:\s*[:=]\s*|\s+)|(?:s[’']appelle|se nomme)\s+)([\p{L}][\p{L}\p{M}’' -]{0,48})(?=\s*$|[.;,!])/iu;
  const agePattern = /\b(?<!\d[.,])(\d{1,2}(?:[.,]\d{1,2})?)(?=\s*(?:ans?|ann[ée]es?|mois)\b)/iu;

  function normalized(value) {
    return String(value ?? "").normalize("NFD").replace(/\p{Diacritic}/gu, "").trim().toLowerCase();
  }

  function animalTerms(query) {
    const words = normalized(query);
    return Object.entries({
      dog: /\b(?:chiens?|chiots?|toutous?|canins?|canides?|golden|retrievers?|labradors?|dogs?|pupp(?:y|ies))\b/,
      cat: /\b(?:chats?|chatons?|cats?|kittens?)\b/,
      rabbit: /\b(?:lapins?|rabbits?)\b/,
    }).filter(([, pattern]) => pattern.test(words)).map(([id]) => id);
  }

  function imageResults(query) {
    const animals = animalTerms(query);
    if (animals.length) return animals;
    return /\b(?:animaux|animal|photos?|images?)\b/.test(normalized(query)) ? ["cat", "dog", "rabbit"] : [];
  }

  function decode(value) {
    const named = { amp: "&", lt: "<", gt: ">", nbsp: " ", quot: '"', apos: "'" };
    return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|nbsp|quot|apos);/gi, (whole, entity) => {
      if (entity[0] !== "#") return named[entity.toLowerCase()] ?? whole;
      const code = /^#x/i.test(entity) ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
      return code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
    });
  }

  function readDocument(html) {
    const lines = [];
    const imageIds = new Set();
    let line = { text: "", centered: false, styles: [] };
    const active = new Set();
    function endLine(centered = line.centered) {
      if (line.text.trim()) lines.push(line);
      line = { text: "", centered, styles: [] };
    }
    for (const token of String(html || "").slice(0, 100000).match(/<[^>]*>|[^<]+/g) || []) {
      if (/^<p(?:\s|>)/i.test(token)) {
        endLine(/\btext-align:\s*center\b/i.test(token));
        active.clear();
      } else if (token === "</p>" || /^<br\b/i.test(token)) {
        endLine();
      } else if (/^<\/?(?:strong|em|u)>$/i.test(token)) {
        const tag = token.replace(/[^a-z]/gi, "").toLowerCase();
        if (token[1] === "/") active.delete(tag);
        else active.add(tag);
      } else if (/^<img\b/i.test(token)) {
        const id = token.match(/\bdata-image-id="([^"]+)"/i)?.[1];
        if (id) imageIds.add(decode(id));
      } else if (token[0] !== "<") {
        const value = decode(token);
        line.text += value;
        for (const part of value.split("")) line.styles.push(new Set(active));
      }
    }
    endLine();
    return { lines, imageIds };
  }

  function styled(line, start, end, mark) {
    return Boolean(line) && end > start && line.styles.slice(start, end)
      .every((styles, offset) => /\s/.test(line.text[start + offset]) || styles.has(mark));
  }

  function field(lines, label, pattern) {
    const labeled = lines.filter(({ text }) => label.test(text));
    for (const line of labeled.length ? labeled : lines) {
      const match = pattern.exec(line.text);
      if (!match) continue;
      const value = match[1].trim();
      if (!value) continue;
      const start = match.index + match[0].lastIndexOf(match[1]) + match[1].indexOf(value);
      return { line, start, end: start + value.length };
    }
    return null;
  }

  function titlePoints(title) {
    const start = title?.text.search(/\S/) ?? 0;
    return {
      bold: Number(styled(title, start, title?.text.trimEnd().length ?? 0, "strong")),
      center: Number(Boolean(title?.centered)),
    };
  }

  function normalizedText(text) {
    return text.trim().replace(/\s+/g, " ").toLowerCase();
  }

  function requiredTitlePoints(lines) {
    const expected = requiredTitle.toLowerCase();
    let best = titlePoints();
    for (const line of lines) {
      if (normalizedText(line.text) !== expected) continue;
      const points = titlePoints(line);
      if (points.bold + points.center > best.bold + best.center) best = points;
      if (best.bold && best.center) break;
    }
    return best;
  }

  function documentPoints(file, folders, downloadedImages, rubricVersion) {
    const insideAnimal = folders.has(file.parentId);
    const { lines, imageIds } = readDocument(file.html);
    const name = field(lines, nameLabel, namePattern);
    const age = field(lines, ageLabel, agePattern);
    const title = rubricVersion >= 4 ? requiredTitlePoints(lines) : titlePoints(
      lines.find((line) => line !== name?.line && line !== age?.line &&
        !nameLabel.test(line.text) && !ageLabel.test(line.text)),
    );
    const image = [...imageIds].some((id) => downloadedImages.has(id));
    return {
      document: 1 + Number(insideAnimal),
      content: Number(Boolean(name)) + Number(Boolean(age)),
      image: image ? 2 : 0,
      ...title,
      underline: age && styled(age.line, age.start, age.end, "u") ? 2 : 0,
      italic: name && styled(name.line, name.start, name.end, "em") ? 1 : 0,
    };
  }

  function bestPhoto(photos, folders, rubricVersion) {
    const acceptDirectSave = rubricVersion >= 3;
    let best = { downloads: 0, rename: 0, move: 0 };
    let bestTotal = 0;
    for (const file of photos) {
      if (file.trashed) continue;
      const inAnimal = folders.has(file.parentId);
      const savedInAnimal = inAnimal && (file.downloadFolderId === file.parentId || !file.moved);
      const downloads = Number(file.wasInDownloads === true || file.parentId === "downloads" ||
        (acceptDirectSave && savedInAnimal));
      const rename = Number(/^labrador\.jpe?g$/i.test(file.name) && (acceptDirectSave || file.renamed === true));
      const move = Number(inAnimal && (acceptDirectSave || file.moved === true));
      const total = downloads + rename + move;
      if (total <= bestTotal) continue;
      best = { downloads, rename, move };
      bestTotal = total;
    }
    return best;
  }

  function inspectEvidence({ files = [], activity = {} } = {}, rubricVersion = version) {
    const entries = Array.isArray(files) ? files.filter((entry) => entry && typeof entry.id === "string") : [];
    const photos = entries.filter((file) => file.kind === "image" && file.sourceId === "dog" && file.downloaded === true);
    const active = entries.filter((file) => !file.trashed);
    const folders = new Set(active.filter((file) => file.kind === "folder" && normalized(file.name) === "animal").map((file) => file.id));
    const photoIds = new Set(photos.map((file) => file.id));
    const documents = active.filter((file) => file.kind === "document");
    const points = {
      browser: activity.browser === true ? 1 : 0,
      search: animalTerms(activity.search).includes("dog") ? 2 : 0,
      download: Number(photos.length > 0),
      ...bestPhoto(photos, folders, rubricVersion),
      folder: folders.size ? 2 : 0,
    };
    const inDownloads = photos.some((file) => !file.trashed && file.parentId === "downloads");
    return { points, folders, photoIds, documents, inDownloads };
  }

  function bestDocument({ folders, photoIds, documents }, rubricVersion) {
    let best = { file: null, points: {} };
    let bestTotal = 0;
    for (const file of documents) {
      const points = documentPoints(file, folders, photoIds, rubricVersion);
      const total = Object.values(points).reduce((sum, value) => sum + value, 0);
      if (total <= bestTotal) continue;
      best = { file, points };
      bestTotal = total;
    }
    return best;
  }

  function parseDocument(html) {
    const root = { tag: "", children: [] };
    const stack = [root];
    const voidTags = new Set(["br", "hr", "img"]);
    const tokens = String(html || "").slice(0, 100000)
      .match(/<!--[\s\S]*?-->|<\/?[a-z][\w-]*(?:[^'"<>]|"[^"]*"|'[^']*')*>|[^<]+|</gi) || [];
    for (const token of tokens) {
      if (token.startsWith("<!--")) continue;
      const current = stack.at(-1);
      const match = /^<(\/?)([a-z][\w-]*)([\s\S]*?)>$/i.exec(token);
      if (!match) {
        current.children.push(decode(token));
        continue;
      }
      const [, closing, name, attributes] = match;
      const tag = name.toLowerCase();
      if (closing) {
        if (current.tag !== tag) return [];
        stack.pop();
        continue;
      }
      const node = { tag, attributes, children: [] };
      current.children.push(node);
      if (!voidTags.has(tag)) {
        if (stack.length >= 32) return [];
        stack.push(node);
      }
    }
    return stack.length === 1 ? root.children : [];
  }

  function attribute(node, name) {
    const attributes = node.attributes.matchAll(/\s+([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^'"=<>\s`]+))/g);
    for (const [, key, quoted, singleQuoted, plain] of attributes) {
      if (key.toLowerCase() === name) return decode(quoted ?? singleQuoted ?? plain);
    }
    return "";
  }

  function declaration(node, name) {
    const rule = attribute(node, "style").split(";").findLast((value) => value.split(":")[0].trim().toLowerCase() === name);
    return rule?.slice(rule.indexOf(":") + 1).trim().toLowerCase() || "";
  }

  function addImage(node, imageIds) {
    const id = attribute(node, "data-image-id");
    if (id) imageIds.add(id);
  }

  function readParagraph(node, page) {
    const centered = declaration(node, "text-align") === "center";
    let line = { text: "", centered, styles: [] };

    function finishLine() {
      if (line.text.trim()) page.lines.push(line);
      line = { text: "", centered, styles: [] };
    }

    function walk(child, active) {
      if (typeof child === "string") {
        line.text += child;
        for (let index = 0; index < child.length; index += 1) line.styles.push(active);
      } else if (child.tag === "img") {
        addImage(child, page.imageIds);
      } else if (child.tag === "br") {
        finishLine();
      } else if (["strong", "em", "u", "span"].includes(child.tag)) {
        const next = new Set(active);
        if (child.tag === "span") {
          const color = declaration(child, "color");
          if (/^(?:red|#f00|#ff0000|rgb\(\s*255\s*,\s*0\s*,\s*0\s*\))$/.test(color)) next.add("red");
          else if (color) next.delete("red");
        } else {
          next.add(child.tag);
        }
        for (const item of child.children) walk(item, next);
      }
    }

    const plain = new Set();
    for (const child of node.children) walk(child, plain);
    finishLine();
  }

  function cellText(node, imageIds) {
    if (typeof node === "string") return node;
    if (node.tag === "img") addImage(node, imageIds);
    if (node.tag === "br") return " ";
    if (!["p", "strong", "em", "u", "span"].includes(node.tag)) return "";
    const inline = node.children.map((child) => cellText(child, imageIds)).join("");
    return node.tag === "p" ? `${inline} ` : inline;
  }

  function structuralChildren(node) {
    return node.children.filter((child) => typeof child !== "string" || child.trim());
  }

  function readTable(node, imageIds) {
    const rows = structuralChildren(node).flatMap((child) =>
      ["thead", "tbody", "tfoot"].includes(child.tag) ? structuralChildren(child) : [child]);
    const cells = rows.map((row) => row.tag === "tr" ? structuralChildren(row) : []);
    const values = cells.map((row) => row.map((cell) =>
      ["th", "td"].includes(cell.tag) ? normalizedText(cell.children.map((child) => cellText(child, imageIds)).join("")) : ""));
    return rows.length === tableLabels.length && cells.every((row, index) => {
      if (row.length !== 2 || row.some((cell) => !["th", "td"].includes(cell.tag) ||
        [attribute(cell, "colspan"), attribute(cell, "rowspan")].some((span) => span && span !== "1"))) return false;
      const [label, choice] = values[index];
      return label === tableLabels[index] && /\p{L}/u.test(choice) &&
        !tableLabels.includes(choice) && !/^(?:à compléter|a completer)$/.test(choice);
    });
  }

  function readPages(html) {
    const emptyPage = () => ({ lines: [], imageIds: new Set(), table: false });
    const pages = [emptyPage()];
    let breaks = 0;
    for (const node of parseDocument(html)) {
      if (node.tag === "hr" && attribute(node, "data-page-break") === "true") {
        breaks += 1;
        if (breaks === 1) pages.push(emptyPage());
        continue;
      }
      const page = pages[breaks];
      if (!page) continue;
      if (node.tag === "p") readParagraph(node, page);
      if (node.tag === "img") addImage(node, page.imageIds);
      if (node.tag === "table") page.table = readTable(node, page.imageIds) || page.table;
    }
    return { pages, breaks };
  }

  function redCatTitle(line) {
    const end = line.text.trimEnd().length;
    const word = end - 4;
    return styled(line, word, end, "red") &&
      !line.styles.slice(0, word).some((styles, index) => /\S/.test(line.text[index]) && styles.has("red"));
  }

  function pageTitlePoints(lines, animal) {
    const expected = requiredTitles[animal].toLowerCase();
    let best = { title: false, red: false };
    for (const line of lines) {
      if (normalizedText(line.text) !== expected) continue;
      const format = titlePoints(line);
      const title = format.bold === 1 && format.center === 1;
      const red = animal === "cat" && redCatTitle(line);
      if (Number(title) + Number(red) > Number(best.title) + Number(best.red)) best = { title, red };
    }
    return best;
  }

  function pairedDocumentPoints(html, savedInAnimal, photos) {
    const { pages, breaks } = readPages(html);
    const points = { save: savedInAnimal, break: breaks === 1 };
    for (const [index, animal] of Object.keys(animalNames).entries()) {
      const page = pages[index];
      if (!page) continue;
      const name = field(page.lines, nameLabel, namePattern);
      const age = field(page.lines, ageLabel, agePattern);
      const { title, red } = pageTitlePoints(page.lines, animal);
      points[`${animal}Title`] = title;
      points[`${animal}Name`] = Boolean(name && styled(name.line, name.start, name.end, "em"));
      points[`${animal}Age`] = Boolean(age && styled(age.line, age.start, age.end, "u"));
      points[`${animal}Image`] = photos[animal].some((file) => page.imageIds.has(file.id));
      points[`${animal}Table`] = page.table;
      if (animal === "cat") points.catRed = red;
    }
    return points;
  }

  function pairedEvaluation({ files = [], activity = {} } = {}, draft) {
    const entries = Array.isArray(files) ? files.filter((entry) => entry && typeof entry.id === "string") : [];
    const active = entries.filter((file) => !file.trashed);
    const folders = new Set(active.filter((file) => file.kind === "folder" && normalized(file.name) === "animal").map((file) => file.id));
    const documents = active.filter((file) => file.kind === "document");
    const photos = Object.fromEntries(Object.keys(animalNames).map((animal) => [
      animal, entries.filter((file) => file.kind === "image" && file.sourceId === animal && file.downloaded === true),
    ]));
    const points = { folder: folders.size > 0 };
    for (const [animal, images] of Object.entries(photos)) {
      const query = activity.searches?.[animal] || (animal === "dog" ? activity.search : "");
      points[`${animal}Search`] = animalTerms(query).includes(animal);
      points[`${animal}Download`] = images.length > 0;
      points[`${animal}File`] = images.some((file) => !file.trashed && folders.has(file.parentId) && photoNames[animal].test(file.name));
    }

    let documentName = "";
    let documentPoints = {};
    if (draft?.fileId || draft?.html) {
      const saved = documents.find((file) => file.id === draft.fileId);
      documentName = saved?.name ?? "";
      documentPoints = pairedDocumentPoints(draft.html, folders.has(saved?.parentId) && !draft.dirty, photos);
    } else {
      let highest = -1;
      for (const file of documents) {
        const result = pairedDocumentPoints(file.html, folders.has(file.parentId), photos);
        const total = Object.values(result).filter(Boolean).length;
        if (total <= highest) continue;
        highest = total;
        documentName = file.name;
        documentPoints = result;
      }
    }

    const checks = Object.fromEntries(pairCriteria.map(([id]) => [id, Boolean(points[id] ?? documentPoints[id])]));
    const criteria = pairCriteria.map(([id, label, max]) => ({ id, label, max, points: Number(checks[id]) }));
    return { checks, criteria, total: criteria.reduce((sum, item) => sum + item.points, 0), documentName };
  }

  function progress(evidence, draft) {
    const { checks, total } = pairedEvaluation(evidence, draft);
    return { checks, total };
  }

  function score(evidence, rubricVersion = version) {
    if (rubricVersion === 5) {
      const { total, criteria, documentName } = pairedEvaluation(evidence);
      return { total, criteria, documentName };
    }
    const desktop = inspectEvidence(evidence, rubricVersion);
    const best = bestDocument(desktop, rubricVersion);
    const points = { ...desktop.points, ...best.points };
    if (rubricVersion === 1) {
      points.download *= 2;
      points.downloads = desktop.inDownloads ? 2 : 0;
    }
    const criteria = [...browserCriteria, ...photoCriteria[Math.min(rubricVersion, 3)], ...documentCriteria];
    const marked = criteria.map(([id, label, max]) => ({ id, label, max, points: points[id] ?? 0 }));
    return {
      total: marked.reduce((sum, item) => sum + item.points, 0),
      criteria: marked,
      documentName: best.file?.name ?? "",
    };
  }

  const rubric = {
    version, requiredTitle, requiredTitles, score, progress, imageResults, animalTerms,
    checklistProgress: (evidence, draft) => progress(evidence, draft).checks,
  };
  if (typeof module === "object" && module.exports) module.exports = rubric;
  else globalThis.DeclicAnimalRubric = rubric;
})();
