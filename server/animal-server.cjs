"use strict";

const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const { isDeepStrictEqual } = require("node:util");
const { score } = require("../src/animal-rubric.js");

const host = "127.0.0.1";
const bodyLimit = 1024 * 1024;
const teacherPage = path.join(__dirname, "animal-results.html");
const submissionPath = "/api/animal-assessment/submissions";
const feedbackPath = "/api/animal-assessment/feedback";
const resultsPath = "/api/animal-assessment/results";
const framePolicy = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

function readJson(request, RequestError, limit = bodyLimit) {
  const type = (request.headers["content-type"] || "").split(";", 1)[0].trim().toLowerCase();
  if (type !== "application/json") {
    request.resume();
    throw new RequestError(415, "La remise doit être envoyée au format JSON.");
  }
  if (Number(request.headers["content-length"]) > limit) {
    request.resume();
    throw new RequestError(413, "La remise dépasse la taille maximale.");
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let length = 0;
    request.on("data", (chunk) => {
      if (length > limit) return;
      length += chunk.length;
      if (length > limit) {
        chunks.length = 0;
        reject(new RequestError(413, "La remise dépasse la taille maximale."));
      } else {
        chunks.push(chunk);
      }
    });
    request.once("end", () => {
      if (length > limit) return;
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new RequestError(400, "La remise envoyée est illisible."));
      }
    });
    request.once("aborted", () => reject(new RequestError(400, "La remise a été interrompue.")));
    request.once("error", reject);
  });
}

function storedName(attemptId) {
  return `${createHash("sha256").update(attemptId).digest("hex")}.json`;
}

function feedbackName(attemptId) {
  return `feedback-${storedName(attemptId)}`;
}

function verifyRetry(previous, submission, RequestError) {
  if (previous?.attemptId !== submission.attemptId ||
      !isDeepStrictEqual(previous.student, submission.student) ||
      !isDeepStrictEqual(previous.result, submission.result)) {
    throw new RequestError(409, "Cette tentative a déjà été remise avec un autre contenu.");
  }
}

async function saveSubmission(directory, submission, verifyRetry) {
  const target = path.join(directory, storedName(submission.attemptId));
  const temporary = path.join(directory, `.${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temporary, JSON.stringify(submission), { flag: "wx", mode: 0o600 });
    await fs.link(temporary, target);
    return { submission, created: true };
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    const previous = JSON.parse(await fs.readFile(target, "utf8"));
    verifyRetry(previous, submission);
    return { submission: previous, created: false };
  } finally {
    await fs.unlink(temporary).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}

async function listSubmissions(directory) {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const fileNames = new Set(entries.filter((entry) => entry.isFile()).map((entry) => entry.name));
  const submissions = await Promise.all(entries
    .filter((entry) => entry.isFile() && /^[a-f0-9]{64}\.json$/.test(entry.name))
    .map(async (entry) => {
      const submission = JSON.parse(await fs.readFile(path.join(directory, entry.name), "utf8"));
      const feedbackFile = feedbackName(submission.attemptId);
      if (fileNames.has(feedbackFile)) {
        submission.feedback = JSON.parse(await fs.readFile(path.join(directory, feedbackFile), "utf8"));
      }
      return submission;
    }));
  return submissions.sort((left, right) => right.submittedAt.localeCompare(left.submittedAt));
}

async function saveFeedbackFile(directory, { attemptId, feedback }) {
  try {
    await fs.access(path.join(directory, storedName(attemptId)));
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
  const temporary = path.join(directory, `.${randomUUID()}.tmp`);
  try {
    await fs.writeFile(temporary, JSON.stringify(feedback), { flag: "wx", mode: 0o600 });
    await fs.rename(temporary, path.join(directory, feedbackName(attemptId)));
    return true;
  } finally {
    await fs.unlink(temporary).catch((error) => {
      if (error.code !== "ENOENT") throw error;
    });
  }
}

function send(response, status, contentType, content, head = false) {
  const data = Buffer.isBuffer(content) ? content : Buffer.from(content);
  response.writeHead(status, {
    "Content-Type": contentType,
    "Content-Length": data.length,
    "Cache-Control": "no-store",
    "Content-Security-Policy": framePolicy,
    "Cross-Origin-Resource-Policy": "same-origin",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  });
  response.end(head ? undefined : data);
}

function sendJson(response, status, value, head = false) {
  send(response, status, "application/json; charset=utf-8", JSON.stringify(value), head);
}

async function handle(request, response, { indexPage, store, acceptedHosts, gradeSubmission,
  cleanFeedbackSubmission, feedbackBodyLimit, RequestError }) {
  const head = request.method === "HEAD";
  try {
    const requestHost = request.headers.host?.toLowerCase();
    if (!acceptedHosts.has(requestHost)) throw new RequestError(403, "Adresse locale non autorisée.");
    if (request.headers.origin && request.headers.origin !== `http://${requestHost}`) {
      throw new RequestError(403, "Origine non autorisée.");
    }
    const url = new URL(request.url, `http://${requestHost}`);
    if (url.host !== requestHost) throw new RequestError(403, "Adresse locale non autorisée.");

    if (request.method === "POST" && url.pathname === submissionPath) {
      const payload = await readJson(request, RequestError);
      const saved = await store.save(gradeSubmission(payload));
      const { attemptId, result, submittedAt } = saved.submission;
      sendJson(response, saved.created ? 201 : 200, { attemptId, result, submittedAt });
      return;
    }
    if (request.method === "POST" && url.pathname === feedbackPath) {
      const payload = cleanFeedbackSubmission(await readJson(request, RequestError, feedbackBodyLimit));
      if (!await store.saveFeedback(payload)) throw new RequestError(404, "Remise introuvable.");
      sendJson(response, 200, { ok: true });
      return;
    }
    if (request.method === "GET" || head) {
      if (url.pathname === resultsPath) {
        sendJson(response, 200, { submissions: await store.list() }, head);
        return;
      }
      if (url.pathname === "/" || url.pathname === "/index.html") {
        send(response, 200, "text/html; charset=utf-8", await fs.readFile(indexPage), head);
        return;
      }
      if (url.pathname === "/prof/animal/" || url.pathname === "/prof/animal") {
        send(response, 200, "text/html; charset=utf-8", await fs.readFile(teacherPage), head);
        return;
      }
    }
    throw new RequestError(404, "Adresse introuvable.");
  } catch (error) {
    if (response.destroyed) return;
    if (!(error instanceof RequestError)) {
      console.error("Erreur du serveur de l’évaluation", error.code || error.name);
      sendJson(response, 500, { error: "Le serveur ne peut pas traiter la demande." }, head);
    } else {
      sendJson(response, error.status, { error: error.message }, head);
    }
  }
}

async function main() {
  const { gradeSubmission: gradeEvidence, cleanFeedbackSubmission, feedbackBodyLimit, RequestError } =
    await import("./animal-evidence.mjs");
  const gradeSubmission = (payload) => gradeEvidence(payload, score);
  const checkRetry = (previous, submission) => verifyRetry(previous, submission, RequestError);
  const [previewDirectory, portArgument, directory] = process.argv.slice(2);
  const port = Number(portArgument);
  if (!previewDirectory || !directory || !path.isAbsolute(previewDirectory) || !path.isAbsolute(directory) ||
      !/^\d+$/.test(portArgument || "") || port < 1 || port > 65535) {
    throw new Error("Usage: node server/animal-server.cjs <abs-preview-directory> <port> <abs-results-directory>");
  }
  const indexPage = path.join(previewDirectory, "index.html");
  if (!(await fs.stat(indexPage)).isFile()) throw new Error("index.html est introuvable.");
  const password = process.env.DECLIC_ANIMAL_DB_PASSWORD;
  let store;
  if (password) {
    const { openPostgres } = require("./animal-postgres.cjs");
    store = await openPostgres(password, checkRetry);
  } else {
    await fs.mkdir(directory, { recursive: true, mode: 0o700 });
    store = {
      save: (submission) => saveSubmission(directory, submission, checkRetry),
      saveFeedback: (payload) => saveFeedbackFile(directory, payload),
      list: () => listSubmissions(directory),
    };
  }
  const acceptedHosts = new Set([host, "localhost"].map((hostname) => port === 80 ? hostname : `${hostname}:${port}`));
  const server = http.createServer((request, response) => {
    void handle(request, response, { store, indexPage, acceptedHosts, gradeSubmission,
      cleanFeedbackSubmission, feedbackBodyLimit, RequestError });
  });
  server.requestTimeout = 15000;
  server.on("error", (error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    console.log(`Évaluation · http://${host}:${port}/?mode=animal`);
    console.log(`Résultats · http://${host}:${port}/prof/animal/`);
  });
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
