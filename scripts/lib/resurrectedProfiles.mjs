// Which profiles scripts/cleanup-resurrected-profiles.mjs may delete. Pure, so
// the rule can be tested: being wrong here deletes a live person's account.

/**
 * Did the deletion this tombstone records actually happen?
 *
 * A tombstone is opened BEFORE anything is destroyed, so its existence proves
 * nothing: a cancelled deletion, or one that crashed early, leaves a tombstone
 * beside a user who is still signed in. `phase: 'irreversible'` is written only
 * once the sign-in account is gone (functions/account/accountPurgeJobs.js).
 * `status: 'done'` with no phase is a job from before the phase was recorded.
 */
export function deletionHappened(tombstone) {
  if (!tombstone || tombstone.status === 'cancelled') return false
  return tombstone.phase === 'irreversible'
    || (tombstone.status === 'done' && !tombstone.phase)
}

/**
 * The verdict on one profile.
 *
 * @param {object}  p
 * @param {object|null} p.tombstone  accountPurgeJobs/{uid}, or null
 * @param {boolean} p.named          passed in with --uids
 * @param {'missing'|'exists'|'unknown'} p.auth  is there still a sign-in account?
 * @returns {{ok: boolean, reason: string}}
 */
export function judgeProfile({ tombstone = null, named = false, auth = 'unknown' }) {
  if (auth === 'exists') {
    return { ok: false, reason: 'the sign-in account still exists, so this is a live user' }
  }
  if (auth !== 'missing') {
    return { ok: false, reason: 'could not check the sign-in account, so it is left alone' }
  }
  if (tombstone) {
    return deletionHappened(tombstone)
      ? { ok: true, reason: named ? 'named, and its deletion ran' : 'its deletion ran but the profile is present' }
      : { ok: named, reason: named
        ? 'named; its deletion never finished, but no sign-in account is left'
        : 'its deletion was cancelled or never finished' }
  }
  return named
    ? { ok: true, reason: 'named explicitly (no tombstone, pre-fix orphan)' }
    : { ok: false, reason: 'no tombstone' }
}
