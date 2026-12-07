import { cleanFeedbackSubmission, feedbackBodyLimit, gradeSubmission, RequestError } from "../../../server/animal-evidence.mjs";
import "../../../src/animal-rubric.js";

type Submission = ReturnType<typeof gradeSubmission>;
type Scorer = Parameters<typeof gradeSubmission>[1];
type CommitResult = { submission?: Submission; created?: boolean; conflict?: boolean };

const { DeclicAnimalRubric: rubric } = globalThis as typeof globalThis & {
  DeclicAnimalRubric: { score: Scorer };
};
const siteOrigin = "https://givros.github.io";
const submissionLimit = 1024 * 1024;
const teacherCode = /^[a-zA-Z0-9_-]{43}$/;
const sessionToken = /^[a-f0-9]{64}$/;
const sessionHeader = "X-Teacher-Session";
const teacherAuthError = "Saisis le code professeur pour accéder aux notes.";
const routes = new Map([
  ["", "POST"],
  ["/feedback", "POST"],
  ["/teacher/login", "POST"],
  ["/teacher/results", "GET"],
]);
const cors = {
  "Access-Control-Allow-Origin": siteOrigin,
  "Access-Control-Allow-Headers": "apikey, content-type, x-teacher-session",
  "Vary": "Origin",
};

function readKeys(name: string): Record<string, string> {
  const raw = Deno.env.get(name);
  return raw ? JSON.parse(raw) : {};
}

const projectUrl = Deno.env.get("SUPABASE_URL");
const secretKey = readKeys("SUPABASE_SECRET_KEYS").default;
const serviceRole = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const publicKeys = new Set([
  Deno.env.get("SUPABASE_ANON_KEY"),
  ...Object.values(readKeys("SUPABASE_PUBLISHABLE_KEYS")),
].filter((key): key is string => typeof key === "string" && key.length > 0));

function json(status: number, payload: object, allowOrigin = true) {
  return Response.json(payload, {
    status,
    headers: {
      ...(allowOrigin ? cors : { "Vary": "Origin" }),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function readJson(request: Request, limit: number) {
  const type = request.headers.get("Content-Type")?.split(";", 1)[0].trim().toLowerCase();
  if (type !== "application/json") {
    throw new RequestError(415, "La demande doit être envoyée au format JSON.");
  }
  if (Number(request.headers.get("Content-Length")) > limit) {
    throw new RequestError(413, "La demande dépasse la taille maximale.");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new RequestError(400, "La demande envoyée est illisible.");
  const decoder = new TextDecoder();
  const chunks: string[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) {
        await reader.cancel();
        throw new RequestError(413, "La demande dépasse la taille maximale.");
      }
      chunks.push(decoder.decode(value, { stream: true }));
    }
    chunks.push(decoder.decode());
    return JSON.parse(chunks.join(""));
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(400, "La demande envoyée est illisible.");
  } finally {
    reader.releaseLock();
  }
}

async function rpc<ResponseBody>(name: string, parameters: object): Promise<ResponseBody> {
  if (!projectUrl || (!secretKey && !serviceRole)) throw new Error("Missing database configuration");
  const headers = new Headers({ "Content-Type": "application/json" });
  if (secretKey) {
    headers.set("apikey", secretKey);
  } else {
    headers.set("apikey", serviceRole!);
    headers.set("Authorization", `Bearer ${serviceRole}`);
  }
  const response = await fetch(new URL(`/rest/v1/rpc/${name}`, projectUrl), {
    method: "POST",
    headers,
    body: JSON.stringify(parameters),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`Database request returned HTTP ${response.status}`);
  return response.json();
}

function hex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function digest(value: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return hex(new Uint8Array(bytes));
}

async function submit(request: Request) {
  const submission = gradeSubmission(await readJson(request, submissionLimit), rubric.score);
  const saved = await rpc<CommitResult>("declic_animal_commit", { p_submission: submission });
  if (saved?.conflict) throw new RequestError(409, "Cette tentative a déjà été remise avec un autre contenu.");
  const receipt = saved?.submission;
  if (receipt?.attemptId !== submission.attemptId || !Number.isInteger(receipt.result?.total) ||
      typeof receipt.submittedAt !== "string" || typeof saved.created !== "boolean") {
    throw new Error("Invalid submission receipt");
  }
  const { attemptId, result, submittedAt } = receipt;
  return json(saved.created ? 201 : 200, { attemptId, result, submittedAt });
}

async function submitFeedback(request: Request) {
  const { attemptId, feedback } = cleanFeedbackSubmission(await readJson(request, feedbackBodyLimit));
  const saved = await rpc<boolean>("declic_animal_save_feedback", { p_attempt_id: attemptId, p_feedback: feedback });
  if (saved !== true) throw new RequestError(404, "Remise introuvable.");
  return json(200, { ok: true });
}

async function logInTeacher(request: Request) {
  const body = await readJson(request, 1024);
  if (typeof body?.code !== "string" || !teacherCode.test(body.code)) {
    throw new RequestError(401, "Code professeur incorrect.");
  }
  const session = hex(crypto.getRandomValues(new Uint8Array(32)));
  const [codeDigest, sessionDigest] = await Promise.all([digest(body.code), digest(session)]);
  const allowed = await rpc<boolean>("declic_animal_teacher_login", {
    p_code_digest: codeDigest,
    p_session_digest: sessionDigest,
  });
  if (allowed !== true) throw new RequestError(401, "Code professeur incorrect.");
  return json(200, { session });
}

async function teacherResults(request: Request) {
  const session = request.headers.get(sessionHeader);
  if (!session || !sessionToken.test(session)) throw new RequestError(401, teacherAuthError);
  const results = await rpc<{ submissions: unknown[] } | null>("declic_animal_teacher_results", {
    p_session_digest: await digest(session),
  });
  if (results === null) throw new RequestError(401, teacherAuthError);
  if (!Array.isArray(results.submissions)) throw new Error("Invalid teacher results");
  return json(200, { submissions: results.submissions });
}

Deno.serve(async (request: Request) => {
  if (request.headers.get("Origin") !== siteOrigin) {
    return json(403, { error: "Cette demande ne vient pas d’Atelier 6e." }, false);
  }

  const route = new URL(request.url).pathname
    .replace(/^\/(?:functions\/v1\/)?declic-animal(?=\/|$)/, "").replace(/\/$/, "");
  const method = routes.get(route);
  if (!method) return json(404, { error: "Adresse introuvable." });
  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: { ...cors, "Access-Control-Allow-Methods": `${method}, OPTIONS`, "Access-Control-Max-Age": "600" },
    });
  }
  if (request.method !== method) return json(405, { error: "Cette demande est indisponible." });
  if (!publicKeys.has(request.headers.get("apikey") ?? "")) {
    return json(401, { error: "La configuration de l’évaluation est invalide." });
  }
  try {
    if (route === "/teacher/login") return await logInTeacher(request);
    if (route === "/teacher/results") return await teacherResults(request);
    if (route === "/feedback") return await submitFeedback(request);
    return await submit(request);
  } catch (error) {
    if (error instanceof RequestError) return json(error.status, { error: error.message });
    console.error("Déclic OS request failed", error instanceof Error ? error.message : "UnknownError");
    return json(503, { error: "Le service est momentanément indisponible. Réessaie dans un instant." });
  }
});
