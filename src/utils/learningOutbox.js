/**
 * Finished activities the server has not counted yet.
 *
 * The streak and the XP are written in a transaction, and a transaction cannot
 * wait for the internet as a plain save does: offline it fails. So the event
 * is kept here, with the time it happened, and `sendWaitingLearning`
 * (learningDay.js) counts it later on the day it was done. Paying twice is
 * impossible either way: each activity is paid under its own key.
 *
 * One list per account, because a phone is shared. No Firebase: node-tested
 * (test:learning-outbox).
 */
export const LEARNING_OUTBOX_PREFIX = 'zx.learningOutbox.v1:'
const KEEP = 60
/** Older than this, the day no longer joins any streak. */
const KEEP_FOR_MS = 30 * 24 * 60 * 60 * 1000

function store(given) {
  if (given) return given
  try { return globalThis.localStorage || null } catch { return null }
}

/** Oldest first: a streak only counts forwards. */
export function waitingLearning(uid, { storage, nowMs = Date.now() } = {}) {
  if (!uid) return []
  try {
    const list = JSON.parse(store(storage)?.getItem(LEARNING_OUTBOX_PREFIX + uid) || '[]')
    return (Array.isArray(list) ? list : [])
      .filter((e) => e?.kind && Number(e.at) > 0 && nowMs - e.at < KEEP_FOR_MS)
      .sort((a, b) => a.at - b.at)
  } catch { return [] }
}

function write(uid, list, storage) {
  try {
    if (list.length) store(storage)?.setItem(LEARNING_OUTBOX_PREFIX + uid, JSON.stringify(list.slice(-KEEP)))
    else store(storage)?.removeItem(LEARNING_OUTBOX_PREFIX + uid)
  } catch { /* storage full or refused: this activity is not counted */ }
}

/** The same activity: it is paid once under its key, so it waits here once too. */
export const sameLearning = (a, b) => a.kind === b.kind && (a.key && b.key ? a.key === b.key : a.at === b.at)

/** @param {{kind: string, key?: string|null, percentage?: number|null, at: number}} event `at`: when it was done */
export function keepLearning(uid, { kind, key = null, percentage = null, at }, { storage } = {}) {
  if (!uid || !kind) return
  const event = { kind, key, percentage, at }
  const list = waitingLearning(uid, { storage })
  if (!list.some((e) => sameLearning(e, event))) write(uid, [...list, event], storage)
}

export function dropLearning(uid, event, { storage } = {}) {
  write(uid, waitingLearning(uid, { storage }).filter((e) => !sameLearning(e, event)), storage)
}
