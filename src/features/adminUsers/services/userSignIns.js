// When each user last signed in — read from Firebase Auth by the admin-only
// adminGetUserSignIns callable (functions/adminUserSignIns.js). Nothing is
// written: Auth already keeps these times for every account.

import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../../../firebase/config'
import { regionFor } from '../../../config/functionRegions'

// Firebase Auth's getUsers() takes at most 100 uids per call; the callable
// refuses more.
export const SIGN_IN_BATCH = 100

let callable = null
function getCallable() {
  if (!callable) {
    callable = httpsCallable(getFunctions(app, regionFor('adminGetUserSignIns')), 'adminGetUserSignIns')
  }
  return callable
}

/**
 * { [uid]: { lastSignInAt, lastActiveAt } } for the given uids (millis or
 * null). Uids Auth has no account for come back as { missing: true }.
 * Batches run one after another so "Load all" never fires dozens at once.
 */
export async function fetchUserSignIns(uids = []) {
  const out = {}
  const list = [...new Set(uids.filter(Boolean))]
  for (let i = 0; i < list.length; i += SIGN_IN_BATCH) {
    Object.assign(out, await fetchUserSignInBatch(list.slice(i, i + SIGN_IN_BATCH)))
  }
  return out
}

/**
 * One call's worth (at most SIGN_IN_BATCH uids). The admin list asks batch
 * by batch so each page of rows fills in as soon as its own answer arrives.
 */
export async function fetchUserSignInBatch(batch = []) {
  const out = {}
  if (!batch.length) return out
  const res = await getCallable()({ uids: batch })
  const { signIns = {}, missing = [] } = res?.data || {}
  for (const uid of batch) {
    if (signIns[uid]) out[uid] = signIns[uid]
    else if (missing.includes(uid)) out[uid] = { lastSignInAt: null, lastActiveAt: null, missing: true }
  }
  return out
}
