/**
 * Callable Cloud Functions for the admin CBC KB editor — insert, update,
 * or delete a row of the Syllabi Studio data without mutating the source
 * JSON. Edits are stored as override docs under
 *   cbcKnowledgeBase/{version}/syllabusOverrides/{rowKey}
 * and applied at read time by syllabiCurriculumData.applyOverridesToRaw.
 *
 * Why a separate overrides collection instead of mutating the JSON:
 *   - The JSON is checked in. Mutating it from runtime would mean either
 *     committing through CI or writing into Hosting, neither of which
 *     Cloud Functions can do.
 *   - Overrides are versioned with the active KB pointer — flipping
 *     _meta.version isolates edits per syllabus generation.
 *   - Rolling back is one Firestore delete, not a git revert.
 */

const {onCall, HttpsError} = require("firebase-functions/v2/https");
const {assertVerifiedAuth} = require("../authGuard");
const {getUserRole, isAdminRole} = require("../aiService");
const {FieldValue, getFirestore} = require("firebase-admin/firestore");
const {invalidateKbCache, getActiveKbVersion} = require("./cbcKnowledge");

const ALLOWED_CELLS = new Set([
  "TOPIC",
  "SUB-TOPIC",
  "SPECIFIC COMPETENCES",
  "LEARNING ACTIVITIES",
  "EXPECTED STANDARD",
]);

// SECURITY_ENDPOINT_AUDIT §4.6 — read the role from users/{uid}, the way every
// other admin callable does, instead of from the custom claim.
//
// The claim is DERIVED from that field (security/adminClaims.js writes it when a
// role is assigned) and only reaches a session on token refresh, which can be up
// to an hour later. So an admin promoted from the admin panel was locked out of
// this one editor until their token happened to roll — failing closed, never an
// escalation, but a confusing hour in which every other admin surface worked and
// the syllabus editor did not.
//
// isAdminRole rather than role === "admin": superAdmin is a strict superset
// everywhere in the app, and the helper exists because bare string comparisons
// here have locked out the project owner before.
async function requireAdmin(req) {
  const uid = await assertVerifiedAuth(req, "Sign in required.");
  const role = await getUserRole(uid);
  if (!isAdminRole(role)) {
    throw new HttpsError("permission-denied", "Admins only.");
  }
}

// A "/" would split the id into a sub-path Firestore refuses, or files where
// nothing reads it. No stored id contains one, so existing ids are unchanged.
// `occurrence` numbers the second and later rows sharing a topic + sub-topic.
function buildRowKey(studioSubject, sheet, topic, subtopic, occurrence = 0) {
  const key = [studioSubject, sheet, topic || "", subtopic || ""]
      .map((p) => String(p || "").trim().toLowerCase()
          .replace(/\s+/g, "_").replace(/\//g, "%2F"))
      .join("||");
  return occurrence > 0 ? `${key}||#${occurrence}` : key;
}

function parseOccurrence(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n < 1000 ? n : 0;
}

/**
 * The override document a request is about. The page sends `overrideId` for a
 * row that already carries a saved change; that id wins, because the row's
 * displayed names may no longer be the ones it was saved under. Anything else
 * is addressed by the row's names.
 */
async function resolveOverride(col, {studioSubject, sheet, topic, subtopic, occurrence, overrideId}) {
  const wanted = typeof overrideId === "string" ? overrideId.trim() : "";
  if (wanted && !wanted.includes("/")) {
    const ref = col.doc(wanted);
    const snap = await ref.get();
    const saved = snap.exists ? (snap.data() || {}) : null;
    if (saved && saved.studioSubject === studioSubject && saved.sheet === sheet) {
      return {id: wanted, ref, saved, byId: true};
    }
  }
  const id = buildRowKey(studioSubject, sheet, topic, subtopic, occurrence);
  const ref = col.doc(id);
  const snap = await ref.get();
  return {id, ref, saved: snap.exists ? (snap.data() || {}) : null, byId: false};
}

function overridesCollection(version) {
  return getFirestore()
      .collection("cbcKnowledgeBase")
      .doc(version)
      .collection("syllabusOverrides");
}

function sanitiseCells(cells) {
  const out = {};
  if (!cells || typeof cells !== "object") return out;
  for (const [k, v] of Object.entries(cells)) {
    if (!ALLOWED_CELLS.has(k)) continue;
    out[k] = String(v ?? "").slice(0, 4000);
  }
  return out;
}

// ── upsertSyllabusRow ──────────────────────────────────────────────────
// Updates an existing row (matched by studioSubject+sheet+topic+subtopic)
// OR inserts a brand-new one when `mode: 'insert'`.

exports.upsertSyllabusRow = onCall(
    {maxInstances: 2, region: "us-central1", timeoutSeconds: 30},
    async (req) => {
      await requireAdmin(req);
      const data = req.data || {};
      const studioSubject = String(data.studioSubject || "").trim();
      const sheet = String(data.sheet || "").trim();
      const topic = String(data.topic || "").trim();
      const subtopic = String(data.subtopic || "").trim();
      const cells = sanitiseCells(data.cells);
      const mode = data.mode === "insert" ? "insert" : "update";

      if (!studioSubject || !sheet) {
        throw new HttpsError("invalid-argument",
            "studioSubject and sheet are required.");
      }
      if (mode === "update" && !topic && !subtopic && !data.overrideId) {
        throw new HttpsError("invalid-argument",
            "Updating a row needs at least one of topic or subtopic.");
      }
      if (!cells.TOPIC && !cells["SUB-TOPIC"] && Object.keys(cells).length === 0) {
        throw new HttpsError("invalid-argument", "cells cannot be empty.");
      }

      const version = await getActiveKbVersion();
      const rowTopic = mode === "insert" ? (cells.TOPIC || topic || "") : topic;
      const rowSubtopic = mode === "insert" ?
        (cells["SUB-TOPIC"] || subtopic || "") :
        subtopic;
      const occurrence = mode === "insert" ? 0 : parseOccurrence(data.occurrence);
      const {id, ref, saved, byId} = await resolveOverride(overridesCollection(version), {
        studioSubject, sheet, topic: rowTopic, subtopic: rowSubtopic, occurrence,
        overrideId: mode === "insert" ? "" : data.overrideId,
      });

      const payload = {
        id,
        studioSubject,
        sheet,
        cells,
        // Editing a row an admin added must leave it an added row: only those
        // are removed outright on delete.
        inserted: mode === "insert" || Boolean(saved && saved.inserted),
        deleted: false,
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: req.auth.uid,
      };
      // Addressed by id, the names already saved are the ones that find the
      // row in the syllabus, so they stay.
      if (!byId) {
        payload.topic = rowTopic;
        payload.subtopic = rowSubtopic;
        if (occurrence) payload.occurrence = occurrence;
      }

      await ref.set(payload, {merge: true});

      invalidateKbCache();
      return {ok: true, id, mode};
    });

// ── deleteSyllabusRow ──────────────────────────────────────────────────
// Tombstones a row. For inserted rows the doc is hard-deleted; for
// base-JSON rows we store a `{deleted: true}` marker so the apply step
// can hide it from both the admin browser and the AI prompt resolver.

exports.deleteSyllabusRow = onCall(
    {maxInstances: 2, region: "us-central1", timeoutSeconds: 30},
    async (req) => {
      await requireAdmin(req);
      const data = req.data || {};
      const studioSubject = String(data.studioSubject || "").trim();
      const sheet = String(data.sheet || "").trim();
      const topic = String(data.topic || "").trim();
      const subtopic = String(data.subtopic || "").trim();

      if (!studioSubject || !sheet) {
        throw new HttpsError("invalid-argument",
            "studioSubject and sheet are required.");
      }

      const version = await getActiveKbVersion();
      const occurrence = parseOccurrence(data.occurrence);
      const {id, ref, saved, byId} = await resolveOverride(overridesCollection(version), {
        studioSubject, sheet, topic, subtopic, occurrence,
        overrideId: data.overrideId,
      });

      if (saved && saved.inserted) {
        await ref.delete();
      } else {
        await ref.set({
          id,
          studioSubject,
          sheet,
          ...(byId ? {} : {topic, subtopic}),
          ...(!byId && occurrence ? {occurrence} : {}),
          deleted: true,
          inserted: false,
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: req.auth.uid,
        }, {merge: true});
      }

      invalidateKbCache();
      return {ok: true, id};
    });

// ── restoreSyllabusRow ─────────────────────────────────────────────────
// Removes a delete tombstone or a cell override, restoring the base
// JSON value. Hard-deletes the override doc.

exports.restoreSyllabusRow = onCall(
    {maxInstances: 2, region: "us-central1", timeoutSeconds: 30},
    async (req) => {
      await requireAdmin(req);
      const data = req.data || {};
      const studioSubject = String(data.studioSubject || "").trim();
      const sheet = String(data.sheet || "").trim();
      const topic = String(data.topic || "").trim();
      const subtopic = String(data.subtopic || "").trim();

      if (!studioSubject || !sheet) {
        throw new HttpsError("invalid-argument",
            "studioSubject and sheet are required.");
      }

      const version = await getActiveKbVersion();
      const {id, ref, saved} = await resolveOverride(overridesCollection(version), {
        studioSubject, sheet, topic, subtopic,
        occurrence: parseOccurrence(data.occurrence),
        overrideId: data.overrideId,
      });
      if (!saved) {
        throw new HttpsError("not-found",
            "No saved change was found for this row. Reload the page and try again.");
      }
      await ref.delete();

      invalidateKbCache();
      return {ok: true, id};
    });
