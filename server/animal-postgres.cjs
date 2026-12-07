"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { Pool } = require("pg");

const selection = 'attempt_id as "attemptId", student, result, submitted_at as "submittedAt"';

async function openPostgres(password, verifyRetry) {
  const pool = new Pool({
    host: "db.yswswuxtdjpewrqzrrnu.supabase.co",
    port: 5432,
    database: "postgres",
    user: "declic_animal_assessment",
    password,
    ssl: {
      ca: fs.readFileSync(path.join(__dirname, "supabase-root.crt")),
      rejectUnauthorized: true,
    },
    max: 3,
    connectionTimeoutMillis: 5000,
    statement_timeout: 5000,
    idleTimeoutMillis: 10000,
    application_name: "declic-os-animal",
  });
  pool.on("error", (error) => console.error("Atelier-IA connection error", error.code || error.name));
  try {
    await pool.query("select attempt_id from declic_animal.submissions limit 0");
  } catch (error) {
    await pool.end();
    throw error;
  }

  return {
    async save(submission) {
      const { attemptId, student, result, submittedAt } = submission;
      const inserted = await pool.query(
        `insert into declic_animal.submissions (attempt_id, student, result, submitted_at)
         values ($1, $2::jsonb, $3::jsonb, $4::timestamptz)
         on conflict (attempt_id) do nothing returning ${selection}`,
        [attemptId, student, result, submittedAt],
      );
      if (inserted.rows.length) return { submission: inserted.rows[0], created: true };
      const existing = await pool.query(
        `select ${selection} from declic_animal.submissions where attempt_id = $1`, [attemptId],
      );
      const previous = existing.rows[0];
      verifyRetry(previous, submission);
      return { submission: previous, created: false };
    },
    async list() {
      const { rows } = await pool.query(
        `select ${selection}, f.response as feedback from declic_animal.submissions
         left join declic_animal.feedback f using (attempt_id) order by submitted_at desc, attempt_id`,
      );
      return rows;
    },
    async saveFeedback({ attemptId, feedback }) {
      const { rows } = await pool.query("select public.declic_animal_save_feedback($1, $2::jsonb) as saved", [attemptId, feedback]);
      return rows[0].saved;
    },
  };
}

module.exports = { openPostgres };
