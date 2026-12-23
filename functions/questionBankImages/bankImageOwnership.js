/**
 * Question-bank rows own their pictures — the effectful half.
 * Why, and the rules: bankImageOwnershipCore.js.
 *
 * `takeBankImageOwnership` copies every picture a bank row shows into
 * `question-bank-images/{bankId}/` and rewrites the row to point at the
 * copies, inside a transaction so a concurrent edit is never overwritten:
 * only URLs still present in the row at write time are swapped. It is used by
 * the trigger below and by the one-off backfill
 * (scripts/backfill-bank-image-ownership.mjs) for rows written before it.
 */

const crypto = require("node:crypto");
const core = require("./bankImageOwnershipCore");
const {copyBlobs, removeBlobs} = require("../assessmentCopy/duplicateAssessment");

async function takeBankImageOwnership({db, bucket, bankId, row, newToken = () => crypto.randomUUID(), now = () => Date.now(), attemptId = crypto.randomUUID().slice(0, 8)}) {
  const plan = core.planBankImageCopies(row, bucket.name);
  if (plan.length === 0) return {copied: 0, rewritten: false};

  const {map, written} = await copyBlobs({
    bucket, plan, newToken, ownerUid: row && row.ownerId,
    destinationFor: (i, path) => core.destinationPath(bankId, attemptId, i, path),
  });
  if (map.size === 0) return {copied: 0, rewritten: false};

  const ref = db.collection("questionBank").doc(bankId);
  let rewritten = false;
  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return;
      const current = snap.data() || {};
      const next = core.rewriteBankData(current.data, map);
      if (next === current.data) return;
      tx.update(ref, {data: next, imagesOwnedAt: now()});
      rewritten = true;
    });
  } catch (err) {
    await removeBlobs(bucket, written);
    throw err;
  }
  // Copies the row no longer pointed at by write time (deleted, or edited
  // away) would be orphans the moment they landed.
  if (!rewritten) await removeBlobs(bucket, written);
  return {copied: rewritten ? written.length : 0, rewritten};
}

// A failed copy is retried rather than acknowledged: until a row owns its
// pictures, deleting the paper question they came from still blanks them. The
// work is idempotent (each attempt copies into its own folder and removes it
// if it loses), so a retry can only finish what an earlier run started. A
// failure that is still failing a day later is given up on and logged; the
// backfill picks those rows up.
const GIVE_UP_AFTER_MS = 24 * 60 * 60 * 1000;

function createQuestionBankImagesOnWrite({onDocumentWritten, getFirestore, getStorage}) {
  return onDocumentWritten(
    {document: "questionBank/{bankId}", region: "africa-south1", timeoutSeconds: 120, memory: "256MiB", retry: true},
    async (event) => {
      const after = event.data && event.data.after && event.data.after.exists ? event.data.after.data() : null;
      if (!after) return; // a deleted row leaves its files for the orphan audit
      const bucket = getStorage().bucket();
      if (core.planBankImageCopies(after, bucket.name).length === 0) return;
      const age = Date.now() - Date.parse(event.time || "");
      try {
        const res = await takeBankImageOwnership({
          db: getFirestore(), bucket, bankId: event.params.bankId, row: after,
        });
        if (res.rewritten) {
          console.log(JSON.stringify({evt: "bankImages.owned", bankId: event.params.bankId, copied: res.copied}));
        }
      } catch (err) {
        const giveUp = Number.isFinite(age) && age > GIVE_UP_AFTER_MS;
        console.error(JSON.stringify({evt: giveUp ? "bankImages.gaveUp" : "bankImages.retrying",
          bankId: event.params.bankId, message: String(err && err.message)}));
        if (!giveUp) throw err;
      }
    },
  );
}

module.exports = {takeBankImageOwnership, createQuestionBankImagesOnWrite};
