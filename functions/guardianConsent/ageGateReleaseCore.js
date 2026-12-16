"use strict";

/**
 * When may a device's age-screen cooldown be released?
 *
 * The cooldown (recordAgeGateAttempt) stops someone re-answering the age
 * screen with a different birthday before an account exists. On a shared
 * school-lab computer it also stopped the NEXT child: the device was held
 * for 24 hours after the first child's account was made, so the second child
 * was told "You have already answered this today".
 *
 * Once the first child's account exists, their answer is recorded on that
 * account, so the device can be released for the next child. Only a freshly
 * created account may release it, so an old account cannot be used to clear
 * the device over and over.
 *
 * Plain CommonJS, no firebase imports, so it tests under bare `node`.
 */

/** How new the signed-in account must be to release the device. */
const RELEASE_WINDOW_MS = 60 * 60 * 1000;

/**
 * @param {{creationTimeMs: number, nowMs: number}} args
 * @return {boolean}
 */
function mayReleaseAgeGate({creationTimeMs, nowMs}) {
  const created = Number(creationTimeMs);
  const now = Number(nowMs);
  if (!Number.isFinite(created) || !Number.isFinite(now) || created <= 0) return false;
  if (created > now + 5 * 60 * 1000) return false; // clock skew guard
  return now - created <= RELEASE_WINDOW_MS;
}

module.exports = {mayReleaseAgeGate, RELEASE_WINDOW_MS};
