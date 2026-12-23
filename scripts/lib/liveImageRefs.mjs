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

/** Folders whose files a document may name by bare path, with no URL. */
const PATH_PREFIXES = [
  "quiz-images/", "assessment-images/", "question-bank-images/", "papers/",
  "lesson-images/", "lesson-files/", "lesson-presentations/", "picture-bank/",
  "visual-studio/",
];
const STORAGE_URL =
  /(?:https?:\/\/firebasestorage\.(?:googleapis\.com|app)\/v0\/b\/[^/\s"]+\/o\/|https?:\/\/storage\.googleapis\.com\/[^/\s"]+\/|gs:\/\/[^/\s"]+\/)([^?#\s"<>\\]+)/g;
const QUOTED_PATH = new RegExp(`"((?:${PATH_PREFIXES.join("|")})[^"\\\\]+)`, "g");

function pathsInString(text, out) {
  const add = (raw) => {
    let path = raw;
    try {
      path = decodeURIComponent(raw);
    } catch { /* a stray % in a file name: keep it as written */ }
    if (path) out.add(path);
    if (raw) out.add(raw);
  };
  const trimmed = text.trim();
  // The whole value may be a bare path, or a gs:// address with spaces in it.
  if (PATH_PREFIXES.some((prefix) => trimmed.startsWith(prefix))) out.add(trimmed);
  const gs = /^gs:\/\/[^/]+\/(.+)$/.exec(trimmed);
  if (gs) out.add(gs[1]);
  for (const [, tail] of text.matchAll(STORAGE_URL)) {
    add(tail);
    // Inside HTML or CSS an address can end at a ' or a ), and both are also
    // legal in a file name. Keep every reading rather than choose one.
    for (let i = 0; i < tail.length; i += 1) {
      if (tail[i] === "'" || tail[i] === ")") add(tail.slice(0, i));
    }
  }
  for (const [, path] of text.matchAll(QUOTED_PATH)) out.add(path);
}

/**
 * Every Storage path a document names ANYWHERE: any field, at any depth, in
 * any string, including a JSON string and HTML with an <img> in it.
 *
 * The field lists below keep falling behind the product (a tick-on-the-paper
 * page, a lesson plan's `diagrams[]`, a paper's cover picture), and each field
 * they do not know is a live picture `--delete` would remove. So the live set
 * is built from this as well, and a new picture field needs no change here.
 */
export function documentStoragePaths(data) {
  const out = new Set();
  const walk = (value) => {
    if (typeof value === "string") {
      if (value.includes("/")) pathsInString(value, out);
    } else if (Array.isArray(value)) {
      value.forEach(walk);
    } else if (value && typeof value === "object") {
      // Plain maps only: a Timestamp shows no picture, and a document
      // reference points back at the whole client.
      const proto = Object.getPrototypeOf(value);
      if (proto === Object.prototype || proto === null) Object.values(value).forEach(walk);
    }
  };
  walk(data);
  return [...out];
}

/** Paths a question-shaped document shows (question docs and bank rows). */
export function questionDocPaths(data, bucketName) {
  return [...new Set([
    ...collectQuestionImagePaths(data || {}, bucketName),
    ...documentStoragePaths(data),
  ])];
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
    ...(q && typeof q === 'object' ? questionDocPaths(q, bucketName) : []),
    ...documentStoragePaths(row),
  ]
}

/** Paths a parent document (a paper or a quiz) shows on itself. */
export function parentDocPaths(data, bucketName) {
  const out = documentStoragePaths(data);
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
  // Documents that are neither a quiz nor a paper but still show a picture
  // from the same folders: `generateDiagram` files every picture under
  // assessment-images/{uid}/diagrams/ whoever asked for it, and crops, tick
  // pages and covers are filed under papers/. Read with documentStoragePaths.
  otherCollections: [
    "aiGenerations", "aiGeneratedContent", "aiGeneratedContentVersions",
    "generatedContent", "agentJobs",
    "visualAssets", "visualProjects", "diagramAssets", "pictureBank",
    "lessons", "lessonPlans", "lessonPlanTemplates", "teacherLibraryItems",
    "shares", "assessmentDrafts", "pastPapers", "games",
    "schoolProfiles", "teacherProfiles",
  ],
  // Subcollections: a teacher's library items, saved drafts, old versions.
  otherGroups: ["items", "drafts", "versions"],
});
