/**
 * Lesson cascade-delete + update-orphan handlers.
 *
 *   onLessonDeleted:  when lessons/{lessonId} is deleted, remove every
 *                     Storage blob attached to it. Sweeps the whole
 *                     `lesson-files/{uid}/{batch}/` and
 *                     `lesson-presentations/{uid}/{batch}/` folders so
 *                     inline rich-text images are caught too.
 *
 *   onLessonUpdated:  detects three update-driven orphan scenarios and
 *                     cleans up the stale blobs:
 *                       1. assetBatchId rotated  → old batch folder dies
 *                       2. PPTX re-imported      → slides removed from
 *                          presentation.slideImages get deleted
 *                       3. file note replaced    → old storagePath dies
 */

const {getStorage} = require("firebase-admin/storage");
const {onDocumentDeleted, onDocumentUpdated} =
  require("firebase-functions/v2/firestore");

const {
  collectLessonPaths,
  ownedLessonPaths,
  collectLessonPrefixes,
  safeDelete,
  deleteByPrefix,
} = require("./helpers");

// Collocated with the (default) Firestore database in africa-south1 so the
// Eventarc trigger and the function compute share a region — no cross-region
// hop per delete/update event. The Storage bucket these handlers sweep is
// also africa-south1, so the blob deletes stay in-region too.
const COMMON_OPTS = {
  document: "lessons/{lessonId}",
  region: "africa-south1",
  timeoutSeconds: 120,
  memory: "256MiB",
};

async function purgeLessonAssets(lessonData) {
  if (!lessonData) return;
  const bucket = getStorage().bucket();

  for (const prefix of collectLessonPrefixes(lessonData)) {
    await deleteByPrefix(bucket, prefix);
  }

  for (const path of ownedLessonPaths(
    collectLessonPaths(lessonData, bucket.name), lessonData.createdBy)) {
    await safeDelete(bucket, path);
  }
}

const onLessonDeleted = onDocumentDeleted(COMMON_OPTS, async (event) => {
  try {
    const data = event.data && event.data.data();
    await purgeLessonAssets(data);
  } catch (err) {
    console.warn("[storageCleanup] onLessonDeleted failed",
      (err && err.message) || err);
  }
});

const onLessonUpdated = onDocumentUpdated(COMMON_OPTS, async (event) => {
  try {
    const before = event.data && event.data.before && event.data.before.data();
    const after = event.data && event.data.after && event.data.after.data();
    if (!before || !after) return;
    const bucket = getStorage().bucket();

    // (1) assetBatchId rotated — clear the old batch folders wholesale.
    const oldBatch = before.assetBatchId;
    const newBatch = after.assetBatchId;
    if (oldBatch && oldBatch !== newBatch) {
      const stale = {createdBy: before.createdBy, assetBatchId: oldBatch};
      for (const prefix of collectLessonPrefixes(stale)) {
        await deleteByPrefix(bucket, prefix);
      }
    }

    // Files this update dropped. Collected first, then filtered to the ones
    // the lesson's author owns, in one place, at the end.
    const dropped = [];

    // (2) PPTX re-imported into the same batch — slideImages array gets
    // replaced. Delete any storagePath that no longer appears in the
    // new array.
    const oldSlides = new Set(
      (Array.isArray(before.presentation && before.presentation.slideImages) ?
        before.presentation.slideImages :
        [])
        .map((s) => s && s.storagePath)
        .filter(Boolean),
    );
    const newSlides = new Set(
      (Array.isArray(after.presentation && after.presentation.slideImages) ?
        after.presentation.slideImages :
        [])
        .map((s) => s && s.storagePath)
        .filter(Boolean),
    );
    for (const path of oldSlides) {
      if (!newSlides.has(path)) dropped.push(path);
    }

    // (2b) PPTX source file replaced.
    const oldSource = before.presentation && before.presentation.sourcePath;
    const newSource = after.presentation && after.presentation.sourcePath;
    if (oldSource && oldSource !== newSource) {
      dropped.push(oldSource);
    }

    // (3) File note swapped out.
    const oldStoragePath = before.storagePath;
    const newStoragePath = after.storagePath;
    if (oldStoragePath && oldStoragePath !== newStoragePath) {
      dropped.push(oldStoragePath);
    }

    for (const path of ownedLessonPaths(dropped, before.createdBy)) {
      await safeDelete(bucket, path);
    }
  } catch (err) {
    console.warn("[storageCleanup] onLessonUpdated failed",
      (err && err.message) || err);
  }
});

module.exports = {onLessonDeleted, onLessonUpdated};
