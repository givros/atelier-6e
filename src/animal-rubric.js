(() => {
  "use strict";

  const version = 4;
  const requiredTitle = "La fiche de mon chien";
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

  function requiredTitlePoints(lines) {
    const expected = requiredTitle.toLowerCase();
    let best = titlePoints();
    for (const line of lines) {
      if (line.text.trim().replace(/\s+/g, " ").toLowerCase() !== expected) continue;
      const points = titlePoints(line);
      if (points.bold + points.center > best.bold + best.center) best = points;
      if (best.bold && best.center) break;
    }
    return best;
  }

  function documentPoints(file, folders, downloadedImages, rubricVersion) {
    const insideAnimal = folders.has(file.parentId);
    const { lines, imageIds } = readDocument(file.html);
    const nameLabel = /^\s*(?:pr[ée]nom|nom)\s*(?:[:=]|$)/iu;
    const ageLabel = /^\s*[âa]ge(?:\s*[:=]|\s+\d|\s*$)/iu;
    const namePattern = /(?:^\s*(?:pr[ée]nom|nom)(?:\s*[:=]\s*|\s+)|(?:s[’']appelle|se nomme)\s+)([\p{L}][\p{L}\p{M}’' -]{0,48})(?=\s*$|[.;,!])/iu;
    const agePattern = /\b(?<!\d[.,])(\d{1,2}(?:[.,]\d{1,2})?)(?=\s*(?:ans?|ann[ée]es?|mois)\b)/iu;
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

  function progress(evidence, draft) {
    const desktop = inspectEvidence(evidence);
    const hasDraft = Boolean(draft?.fileId || draft?.html);
    let points;
    if (hasDraft) {
      const saved = desktop.documents.find((file) => file.id === draft.fileId);
      points = documentPoints({ html: draft.html, parentId: saved?.parentId }, desktop.folders, desktop.photoIds, version);
      if (!saved || draft.dirty) points.document = 0;
    } else {
      points = bestDocument(desktop, version).points;
    }
    const checks = {
      search: desktop.points.browser === 1 && desktop.points.search === 2,
      download: desktop.points.downloads === 1,
      folder: desktop.points.folder === 2,
      rename: desktop.points.rename === 1,
      move: desktop.points.move === 1,
      title: points.bold === 1 && points.center === 1,
      identity: points.content === 2,
      italic: points.italic === 1,
      underline: points.underline === 2,
      image: points.image === 2,
      save: points.document === 2,
    };
    const total = Object.values({ ...desktop.points, ...points }).reduce((sum, value) => sum + value, 0);
    return { checks, total };
  }

  function score(evidence, rubricVersion = version) {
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
    version, requiredTitle, score, progress, imageResults, animalTerms,
    checklistProgress: (evidence, draft) => progress(evidence, draft).checks,
  };
  if (typeof module === "object" && module.exports) module.exports = rubric;
  else globalThis.DeclicAnimalRubric = rubric;
})();
