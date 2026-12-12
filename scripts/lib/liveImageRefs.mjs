/**
 * Which Storage objects a database document still shows — for the orphan
 * audit (scripts/audit-storage.mjs --orphans --delete).
 *
 * The audit used to keep its own short list of image fields, which had
 * drifted from the one the storage-cleanup triggers use: it missed a
 * question's stacked figures (`images[].url`), every picture on a paper
 * document (`passages[].imageUrl`) and every picture a question-bank row
 * still shows. After the seven-day cutoff those LIVE files read as orphans,
 * and `--delete` would have removed them. So the question fields come from
 * the triggers' own collector (functions/storageCleanup/helpers.js), and the
 * documents that are not question docs are listed here, in one place.
 *
 * Erring wide is the safe direction: a file wrongly counted as live costs
 * some bytes; a file wrongly counted as an orphan is a picture gone from a
 * teacher's paper.
 */
import {createRequire} from "node:module";

const require = createRequire(import.meta.url);
const {collectQuestionImagePaths} = require("../../functions/storageCleanup/helpers.js");

/** Paths a question-shaped document shows (question docs and bank rows). */
export function questionDocPaths(data, bucketName) {
  return collectQuestionImagePaths(data || {}, bucketName);
}

/**
 * Paths a question-bank row shows. A bank row stores its question as a JSON
 * STRING in `data` (buildBankRow), so its pictures are not top-level fields —
 * read as a question doc, a bank row shows nothing, and every picture only the
 * bank holds would look like an orphan.
 */
export function bankRowPaths(row, bucketName) {
  let q = null
  try {
    q = typeof row?.data === 'string' ? JSON.parse(row.data) : null
  } catch { q = null }
  return [
    ...collectQuestionImagePaths(row || {}, bucketName),
    ...(q && typeof q === 'object' ? collectQuestionImagePaths(q, bucketName) : []),
  ]
}

/** Paths a parent document (a paper or a quiz) shows on itself. */
export function parentDocPaths(data, bucketName) {
  const out = [];
  if (data && Array.isArray(data.passages)) {
    for (const p of data.passages) {
      if (p && p.imageUrl) out.push(...collectQuestionImagePaths({imageUrl: p.imageUrl}, bucketName));
    }
  }
  return out;
}

/** The collections whose documents can show a quiz/assessment image. */
export const LIVE_REF_SOURCES = Object.freeze({
  questionGroups: ["questions"],
  parentCollections: ["assessments", "quizzes"],
  bankCollections: ["questionBank"],
});
