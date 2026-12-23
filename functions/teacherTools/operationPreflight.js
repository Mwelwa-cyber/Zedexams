/**
 * The work between reserving an AI operation and calling the provider: the
 * usage meter, the curriculum lookup.
 *
 * A generator reserves first, so a refusal here (a used-up monthly or daily
 * limit is the usual one) used to throw past every failAiOperation call and
 * leave `aiOperations/{key}` in 'processing' with nothing running. The teacher
 * bought a top-up, pressed Generate again with the same inputs, and was told
 * the request was already in progress.
 *
 * Nothing has been sent to the provider at this point, so the operation is
 * closed as a `preflight` failure: the same key may try again at once, and it
 * does not use up one of the key's provider retries.
 */

const {failAiOperation} = require("../aiOperations");

async function failOperationOnThrow(idempotencyKey, work) {
  try {
    return await work;
  } catch (err) {
    try {
      await failAiOperation({idempotencyKey, err, usageCharged: 0, preflight: true});
    } catch (opErr) {
      // Best-effort: the original refusal is what the teacher must see. A
      // record left behind is picked up by the stale-processing rule.
      console.error("[operationPreflight] failAiOperation failed", {idempotencyKey}, opErr);
    }
    throw err;
  }
}

/**
 * The same, for work done AFTER the meter was charged and still before the
 * provider call (opening the result document, reading the band or syllabus).
 * The slot is handed back as well, since nothing was generated for it.
 *
 * `refundGeneration` is passed in rather than required, so a generator keeps
 * one meter binding.
 */
async function refundOperationOnThrow({idempotencyKey, uid, usage, tool, refundGeneration}, work) {
  try {
    return await work;
  } catch (err) {
    try {
      await refundGeneration(uid, usage, tool);
    } catch (refundErr) {
      console.error("[operationPreflight] refund failed", {uid, tool, idempotencyKey}, refundErr);
    }
    return failOperationOnThrow(idempotencyKey, Promise.reject(err));
  }
}

/**
 * The meter charged ALONGSIDE the lookups, as most generators do to save a
 * round trip. A bare Promise.all loses the slot when a lookup fails after the
 * charge went through; here the charge is waited for and handed back.
 *
 * Returns what Promise.all([...lookups, charge]) would.
 */
async function chargeWithLookups({idempotencyKey, uid, tool, refundGeneration}, lookups, charge) {
  const [found, charged] = await Promise.allSettled([Promise.all(lookups), charge]);
  if (charged.status === "rejected") {
    return failOperationOnThrow(idempotencyKey, Promise.reject(charged.reason));
  }
  const usage = charged.value;
  if (found.status === "rejected") {
    return refundOperationOnThrow(
        {idempotencyKey, uid, usage, tool, refundGeneration}, Promise.reject(found.reason));
  }
  return [...found.value, usage];
}

module.exports = {failOperationOnThrow, refundOperationOnThrow, chargeWithLookups};
