/**
 * What this phone keeps about a paper's quiz: the run under way (one per paper,
 * owner and mode) and the last practice run finished.
 *
 * The owner is part of every key, so two learners on one phone never meet each
 * other's answers. `takeVisitorWork` (shared/utils/visitorWork.js) is the only
 * thing that moves a key from one owner to another.
 *
 * Every call is best effort: private mode and a full phone must never stop a
 * quiz. No React, no Firebase: node-tested (test:paper-device-runs).
 */
import { resolveVisitorId } from '../../../../utils/visitorId.js'
import { PAPER_DONE_PREFIX, PAPER_RUN_PREFIX, PRACTICE_SUFFIX } from '../../../../shared/utils/visitorWork.js'
import { cleanAnswers } from './attemptResume.js'
import { QUIZ_MODE } from './quizModes.js'

function readKey(key) {
  try { return JSON.parse(window.localStorage.getItem(key) || 'null') } catch { return null }
}

function removeKey(key) {
  try { window.localStorage.removeItem(key) } catch { /* ignore */ }
}

// One device copy per paper AND mode, so sitting the exam never overwrites the
// learner's practice run. The exam keeps the original key; a practice run
// saved there before the split is still read, and moved when either starts.
function runKey(paperId, uid, mode) {
  const base = `${PAPER_RUN_PREFIX}${paperId}:${resolveVisitorId(uid)}`
  return mode === QUIZ_MODE.PRACTICE ? `${base}${PRACTICE_SUFFIX}` : base
}

export function readRun(paperId, uid, mode) {
  return readKey(runKey(paperId, uid, mode))
}

export function writeRun(paperId, uid, value) {
  try {
    // `savedAtMs` lets a resume tell whether this copy is newer than the
    // server's (attemptResume.js).
    window.localStorage.setItem(runKey(paperId, uid, value.mode), JSON.stringify({ ...value, savedAtMs: Date.now() }))
  } catch { /* private mode, quota — the server copy is the durable one */ }
}

export function clearRun(paperId, uid, mode) {
  removeKey(runKey(paperId, uid, mode))
}

/** The papers this phone holds an exam run for, for one learner. */
export function examRunsOf(uid) {
  try {
    return entries(PAPER_RUN_PREFIX, `:${resolveVisitorId(uid)}`)
      .filter(([, run]) => run?.attemptId && run.mode !== QUIZ_MODE.PRACTICE)
      .map(([paperId]) => paperId)
  } catch { return [] }
}

/** Move a practice run saved under the shared key to its own. */
export function splitOldRun(paperId, uid) {
  if (readRun(paperId, uid, QUIZ_MODE.EXAM)?.mode !== QUIZ_MODE.PRACTICE) return
  try {
    const from = runKey(paperId, uid, QUIZ_MODE.EXAM)
    const to = runKey(paperId, uid, QUIZ_MODE.PRACTICE)
    if (!window.localStorage.getItem(to)) window.localStorage.setItem(to, window.localStorage.getItem(from))
    window.localStorage.removeItem(from)
  } catch { /* storage unavailable: nothing to move */ }
}

/** The practice run under way, wherever it was saved, or null. */
export function readPracticeRun(paperId, uid) {
  const own = readRun(paperId, uid, QUIZ_MODE.PRACTICE)
  if (own) return own
  const shared = readRun(paperId, uid, QUIZ_MODE.EXAM)
  return shared?.mode === QUIZ_MODE.PRACTICE ? shared : null
}

// ── The last practice run finished ───────────────────────────────────────

const doneKey = (paperId, uid) => `${PAPER_DONE_PREFIX}${paperId}:${resolveVisitorId(uid)}`

/**
 * Kept in the shape of a finished practice cursor, so `reviewFromPractice`
 * marks it again from the answers and no marked copy is stored.
 */
export function writeDone(paperId, uid, { answers, right, total }) {
  if (Object.keys(answers || {}).length === 0) return
  try {
    window.localStorage.setItem(doneKey(paperId, uid), JSON.stringify({ answers, right, total, finishedAtMs: Date.now() }))
  } catch { /* private mode, quota */ }
}

/** @returns {{finished: true, answered: object, right: number, total: number, updatedAt: number} | null} */
export function readDone(paperId, uid) {
  const v = readKey(doneKey(paperId, uid))
  const answered = cleanAnswers(v?.answers)
  if (Object.keys(answered).length === 0 || !(Number(v.total) > 0)) return null
  return {
    finished: true,
    answered,
    right: Math.max(0, Number(v.right) || 0),
    total: Number(v.total),
    updatedAt: Number(v.finishedAtMs) || 0,
  }
}

export function clearDone(paperId, uid) {
  removeKey(doneKey(paperId, uid))
}

// ── The Papers list ──────────────────────────────────────────────────────

/** Every key that starts with `prefix` and ends with `suffix`, as [paperId, value]. */
function entries(prefix, suffix) {
  const out = []
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const key = window.localStorage.key(i)
    if (key?.startsWith(prefix) && key.endsWith(suffix)) out.push([key.slice(prefix.length, -suffix.length), readKey(key)])
  }
  return out
}

/**
 * The practice runs on this phone, under way and finished, in the shape of the account's cursors
 * (`practiceProgress`), so the list says "Question 5" and "Carry on" for a
 * visitor exactly as it does for a learner. No database read.
 */
export function devicePracticeRows(uid) {
  const rows = new Map()
  try {
    const mine = `:${resolveVisitorId(uid)}`
    // A run under way is read last: it is newer than the one finished before it.
    for (const [paperId] of entries(PAPER_DONE_PREFIX, mine)) {
      const done = readDone(paperId, uid)
      if (done) rows.set(paperId, { paperId, answered: done.answered, updatedAt: done.updatedAt, finished: true })
    }
    for (const [paperId, run] of entries(PAPER_RUN_PREFIX, `${mine}${PRACTICE_SUFFIX}`)) {
      const answered = cleanAnswers(run?.answers)
      if (Object.keys(answered).length === 0) continue
      rows.set(paperId, { paperId, answered, updatedAt: Number(run.savedAtMs) || 0, finished: false })
    }
  } catch { /* storage refused */ }
  return [...rows.values()]
}

/**
 * The account's record with this phone's runs added, for papers the account
 * says nothing about. A paper the server knows is left to the server.
 */
export function withDeviceRuns(record, rows) {
  const base = { submitted: [], live: [], practice: [], ...(record || {}) }
  const known = new Set([...base.submitted, ...base.live, ...base.practice].map((r) => r?.paperId))
  const added = rows.filter((r) => !known.has(r.paperId))
  return added.length ? { ...base, practice: [...base.practice, ...added] } : base
}
