(() => {
  "use strict";

  const criteria = [
    ["browser", "Ouvrir le navigateur", 1],
    ["search", "Rechercher une image de chien", 2],
    ["download", "Télécharger une image de chien", 2],
    ["downloads", "Ranger l’image dans Téléchargements", 2],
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
      dog: /\b(?:chiens?|chiots?|toutous?|canins?|canides?|golden|retrievers?|dogs?|pupp(?:y|ies))\b/,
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

  function documentPoints(file, folders, downloadedImages) {
    const insideAnimal = folders.has(file.parentId);
    const { lines, imageIds } = readDocument(file.html);
    const nameLabel = /^\s*(?:pr[ée]nom|nom)\s*(?:[:=]|$)/iu;
    const ageLabel = /^\s*[âa]ge(?:\s*[:=]|\s+\d|\s*$)/iu;
    const namePattern = /(?:^\s*(?:pr[ée]nom|nom)(?:\s*[:=]\s*|\s+)|(?:s[’']appelle|se nomme)\s+)([\p{L}][\p{L}\p{M}’' -]{0,48})(?=\s*$|[.;,!])/iu;
    const agePattern = /\b(?<!\d[.,])(\d{1,2}(?:[.,]\d{1,2})?)(?=\s*(?:ans?|ann[ée]es?|mois)\b)/iu;
    const name = field(lines, nameLabel, namePattern);
    const age = field(lines, ageLabel, agePattern);
    const title = lines.find((line) => line !== name?.line && line !== age?.line &&
      !nameLabel.test(line.text) && !ageLabel.test(line.text));
    const image = [...imageIds].some((id) => downloadedImages.has(id));
    const titleStart = title?.text.search(/\S/) ?? 0;
    return {
      document: 1 + Number(insideAnimal),
      content: Number(Boolean(name)) + Number(Boolean(age)),
      image: image ? 2 : 0,
      bold: Number(styled(title, titleStart, title?.text.trimEnd().length ?? 0, "strong")),
      center: Number(Boolean(title?.centered)),
      underline: age && styled(age.line, age.start, age.end, "u") ? 2 : 0,
      italic: name && styled(name.line, name.start, name.end, "em") ? 1 : 0,
    };
  }

  function inspectEvidence({ files = [], activity = {} } = {}) {
    const entries = Array.isArray(files) ? files.filter((entry) => entry && typeof entry.id === "string") : [];
    const photos = entries.filter((file) => file.kind === "image" && file.sourceId === "dog" && file.downloaded === true);
    const active = entries.filter((file) => !file.trashed);
    const folders = new Set(active.filter((file) => file.kind === "folder" && normalized(file.name) === "animal").map((file) => file.id));
    const photoIds = new Set(photos.map((file) => file.id));
    const documents = active.filter((file) => file.kind === "document");
    const points = {
      browser: activity.browser === true ? 1 : 0,
      search: animalTerms(activity.search).includes("dog") ? 2 : 0,
      download: photos.length ? 2 : 0,
      downloads: photos.some((file) => !file.trashed && file.parentId === "downloads") ? 2 : 0,
      folder: folders.size ? 2 : 0,
    };
    return { points, folders, photoIds, documents };
  }

  function bestDocument({ folders, photoIds, documents }) {
    let best = { file: null, points: {} };
    let bestTotal = 0;
    for (const file of documents) {
      const points = documentPoints(file, folders, photoIds);
      const total = Object.values(points).reduce((sum, value) => sum + value, 0);
      if (total <= bestTotal) continue;
      best = { file, points };
      bestTotal = total;
    }
    return best;
  }

  function checklistProgress(evidence, draft) {
    const desktop = inspectEvidence(evidence);
    const hasDraft = Boolean(draft?.fileId || draft?.html);
    const document = hasDraft
      ? {
          file: desktop.documents.find((file) => file.id === draft.fileId),
          points: documentPoints(draft, desktop.folders, desktop.photoIds),
        }
      : bestDocument(desktop);
    return {
      search: desktop.points.browser === 1 && desktop.points.search === 2,
      download: desktop.points.downloads === 2,
      folder: desktop.points.folder === 2,
      title: document.points.bold === 1 && document.points.center === 1,
      identity: document.points.content === 2,
      italic: document.points.italic === 1,
      underline: document.points.underline === 2,
      image: document.points.image === 2,
      save: desktop.folders.has(document.file?.parentId) && !(hasDraft && draft.dirty),
    };
  }

  function score(evidence) {
    const desktop = inspectEvidence(evidence);
    const best = bestDocument(desktop);
    const points = { ...desktop.points, ...best.points };
    const marked = criteria.map(([id, label, max]) => ({ id, label, max, points: points[id] ?? 0 }));
    return {
      total: marked.reduce((sum, item) => sum + item.points, 0),
      criteria: marked,
      documentName: best.file?.name ?? "",
    };
  }

  const rubric = { score, checklistProgress, imageResults, animalTerms };
  if (typeof module === "object" && module.exports) module.exports = rubric;
  else globalThis.DeclicAnimalRubric = rubric;
})();
