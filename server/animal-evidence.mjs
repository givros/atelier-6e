import feedbackOptions from "../src/animal-feedback-options.json" with { type: "json" };

const fileKinds = new Set(["file", "folder", "image", "document"]);
const errorText = "Les données de la remise sont incomplètes ou invalides.";
export const feedbackBodyLimit = 4096;
const feedbackError = "Les réponses du questionnaire sont incomplètes ou invalides.";

export class RequestError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isIdentifier(value) {
  return typeof value === "string" && /^[a-z0-9][a-z0-9._:-]{0,119}$/i.test(value);
}

function studentField(value, pattern, maximum) {
  if (typeof value !== "string" || value.length > maximum * 2) throw new RequestError(400, errorText);
  const field = value.normalize("NFC").trim();
  if (field.length > maximum || !pattern.test(field)) throw new RequestError(400, errorText);
  return field;
}

function cleanStudent(student) {
  if (!isRecord(student)) throw new RequestError(400, errorText);
  const personName = /^[\p{L}\p{M}][\p{L}\p{M} .’'-]*$/u;
  const groupName = /^[\p{L}\p{M}\d][\p{L}\p{M}\d .’'º°_-]*$/u;
  return {
    firstName: studentField(student.firstName, personName, 60),
    lastName: studentField(student.lastName, personName, 80),
    className: studentField(student.className, groupName, 35),
  };
}

function plainField(value, maximum) {
  return typeof value === "string" && value.length <= maximum &&
    !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value);
}

function cleanFile(file) {
  if (!isRecord(file)) throw new RequestError(400, errorText);
  const downloadsRoot = file.id === "downloads" && file.kind === "folder" && file.parentId === null;
  if (!isIdentifier(file.id) || !fileKinds.has(file.kind) ||
      !plainField(file.name, 150) || !file.name.trim() ||
      (!downloadsRoot && !isIdentifier(file.parentId)) ||
      (file.sourceId != null && !isIdentifier(file.sourceId)) ||
      (file.downloadFolderId != null && !isIdentifier(file.downloadFolderId)) ||
      (file.trashed != null && typeof file.trashed !== "boolean") ||
      (file.downloaded != null && typeof file.downloaded !== "boolean") ||
      (file.wasInDownloads != null && typeof file.wasInDownloads !== "boolean") ||
      (file.renamed != null && typeof file.renamed !== "boolean") ||
      (file.moved != null && typeof file.moved !== "boolean") ||
      (file.html != null && (typeof file.html !== "string" || file.html.length > 100000))) {
    throw new RequestError(400, errorText);
  }
  return {
    id: file.id,
    name: file.name,
    kind: file.kind,
    parentId: file.parentId,
    sourceId: file.sourceId,
    downloadFolderId: file.downloadFolderId,
    html: file.kind === "document" ? file.html : undefined,
    trashed: file.trashed === true,
    downloaded: file.downloaded === true,
    wasInDownloads: file.wasInDownloads === true,
    renamed: file.renamed === true,
    moved: file.moved === true,
  };
}

function cleanEvidence(evidence, version) {
  if (!isRecord(evidence) || !Array.isArray(evidence.files) || evidence.files.length > 500 ||
      !isRecord(evidence.activity)) throw new RequestError(400, errorText);
  const { browser, search, searches } = evidence.activity;
  if ((browser != null && typeof browser !== "boolean") || (search != null && !plainField(search, 160))) {
    throw new RequestError(400, errorText);
  }
  const files = evidence.files.map(cleanFile);
  if (new Set(files.map((file) => file.id)).size !== files.length) throw new RequestError(400, errorText);
  const activity = { browser: browser === true, search: search || "" };
  if (version >= 5 && searches != null) {
    if (!isRecord(searches) || [searches.dog, searches.cat].some((query) => query != null && !plainField(query, 160))) {
      throw new RequestError(400, errorText);
    }
    activity.searches = { dog: searches.dog || "", cat: searches.cat || "" };
  }
  return { files, activity };
}

export function gradeSubmission(payload, score) {
  if (!isRecord(payload) || !isIdentifier(payload.attemptId) || payload.attemptId.length < 8) {
    throw new RequestError(400, errorText);
  }
  const version = payload.rubricVersion ?? 1;
  if (![1, 2, 3, 4, 5].includes(version)) throw new RequestError(400, errorText);
  const student = cleanStudent(payload.student);
  const evidence = cleanEvidence(payload.evidence, version);
  const { total, criteria, documentName } = score(evidence, version);
  return {
    attemptId: payload.attemptId,
    student,
    result: { total, criteria, documentName },
    submittedAt: new Date().toISOString(),
  };
}

function cleanChoices(values, options) {
  if (!Array.isArray(values) || values.length > options.length || values.some((value) => !options.includes(value))) {
    throw new RequestError(400, feedbackError);
  }
  return options.filter((option) => values.includes(option));
}

export function cleanFeedbackSubmission(payload) {
  if (!isRecord(payload) || typeof payload.attemptId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(payload.attemptId) ||
      !isRecord(payload.feedback)) throw new RequestError(400, feedbackError);
  const { feedback, attemptId } = payload;
  if (typeof feedback.noHelp !== "boolean" || typeof feedback.note !== "string" ||
      feedback.note.length > feedbackOptions.noteLimit ||
      /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(feedback.note)) {
    throw new RequestError(400, feedbackError);
  }
  const subjects = cleanChoices(feedback.subjects, feedbackOptions.subjects);
  const needs = cleanChoices(feedback.needs, feedbackOptions.needs);
  const note = feedback.note.replace(/\r\n?/g, "\n").trim();
  const hasDetail = Boolean(subjects.length || needs.length || note);
  if (feedback.noHelp === hasDetail) throw new RequestError(400, feedbackError);
  return { attemptId, feedback: { subjects, needs, note, noHelp: feedback.noHelp } };
}
