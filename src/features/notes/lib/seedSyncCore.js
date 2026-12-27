// src/features/notes/lib/seedSyncCore.js
//
// Pure rules for the notes auto-import (components/NotesSeedAutoSync.jsx).
//
// Why it exists: the learner notes and their end quizzes live in Firestore,
// but their source is the committed bundle (seed/grade7Seed.json +
// seed/grade4Seed.json). A merged change to the bundle — a new note, a
// rewritten quiz bank (`quizRev`), a fixed question — reached learners only
// after an admin pressed "Import Grade-7 set". Until then a new note was
// missing and a changed one kept a stale or broken quiz link, so the end
// quiz "did not work" until the next manual import.
//
// Now the app remembers, in settings/notesSeedSync, a fingerprint of the
// bundle it last imported. When an admin opens the app and the deployed
// bundle's fingerprint differs, the same importer runs by itself. A weekly
// re-run also repairs quiz links that broke for any other reason (the
// importer re-creates a missing or broken quiz, but not one an admin turned
// off).
//
// Everything here is pure so it can be tested without Firebase.

/** A claim on the import, so two admin tabs never import at once. */
export const SYNC_LOCK_MS = 15 * 60 * 1000
/** After a failed run, wait this long before trying the same bundle again. */
export const SYNC_RETRY_MS = 60 * 60 * 1000
/** Re-run on an unchanged bundle this often, to repair broken quiz links. */
export const SYNC_RECHECK_MS = 7 * 24 * 60 * 60 * 1000

/**
 * FNV-1a (32-bit) over a string, as 8 hex digits, with the length appended.
 * Not a security hash: it only has to change when the bundle changes.
 */
export function fingerprintText(text) {
  const s = String(text ?? '')
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return `${h.toString(16).padStart(8, '0')}-${s.length}`
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0)

/**
 * True when `fingerprint` is a bundle the live notes have already moved past.
 * `marker.seen` lists every bundle tried so far (kept by seedAutoSync), so
 * no version number has to be raised by hand. A change that is deliberately
 * rolled back looks the same; the "Import Grade-7 set" button imports it.
 */
export function isOlderBundle(marker, fingerprint) {
  const m = marker || {}
  if (!fingerprint) return false
  // `seen` holds failed bundles too: the one that failed last is the newest,
  // and must be tried again.
  if (m.failedFingerprint === fingerprint) return false
  // A newer bundle was tried and only partly landed: the last good one is old.
  if (m.failedFingerprint && m.failedFingerprint !== fingerprint && m.fingerprint === fingerprint) return true
  return m.fingerprint !== fingerprint && Array.isArray(m.seen) && m.seen.includes(fingerprint)
}

/**
 * What to do, given the stored marker (settings/notesSeedSync, or null) and
 * the deployed bundle's fingerprint.
 *
 *   'locked' — another run claimed the import less than SYNC_LOCK_MS ago
 *   'older'  — this bundle was imported before and a newer one has replaced
 *              it: the app asking is out of date (a tab left open since
 *              before a deploy), and importing would put old notes back
 *   'skip'   — this bundle is already imported (and checked recently), or
 *              it failed less than SYNC_RETRY_MS ago
 *   'run'    — import now
 */
export function seedSyncDecision(marker, fingerprint, now = Date.now()) {
  const m = marker || {}
  const running = num(m.runningSince)
  if (running && now - running < SYNC_LOCK_MS) return 'locked'
  if (isOlderBundle(m, fingerprint)) return 'older'
  if (m.failedFingerprint === fingerprint && now - num(m.failedAt) < SYNC_RETRY_MS) return 'skip'
  if (m.fingerprint === fingerprint && now - num(m.importedAt) < SYNC_RECHECK_MS) return 'skip'
  return 'run'
}

/**
 * The fields to store once a run ends. A run with any failed note keeps the
 * old fingerprint, so the next admin visit (after SYNC_RETRY_MS) tries again.
 */
export function seedSyncResultFields(fingerprint, summary, now = Date.now(), { auto = true } = {}) {
  const s = summary || {}
  const counts = {
    created: num(s.created), updated: num(s.updated), published: num(s.published),
    quizzes: num(s.quizzes), repaired: num(s.repaired), replaced: num(s.replaced), failed: num(s.failed),
    filled: num(s.filled), emptyOff: num(s.emptyOff),
  }
  const base = { runningSince: null, lastRunAt: now, lastRunAuto: !!auto, lastSummary: counts }
  if (s.error || counts.failed > 0) {
    return { ...base, failedFingerprint: fingerprint, failedAt: now, lastError: String(s.error || `${counts.failed} note(s) failed`) }
  }
  return { ...base, fingerprint, importedAt: now, failedFingerprint: null, failedAt: null, lastError: null }
}

/** One line for the admin import panel, or null when nothing has run yet. */
export function seedSyncStatusLine(marker) {
  const m = marker || {}
  if (!num(m.lastRunAt)) return null
  const when = new Date(num(m.lastRunAt)).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const how = m.lastRunAuto ? 'by itself' : 'from this button'
  if (m.lastError) return `Last import (${how}, ${when}) had a problem: ${m.lastError}. It will try again.`
  const s = m.lastSummary || {}
  const changed = num(s.created) + num(s.updated) + num(s.published)
  const quizzes = num(s.quizzes)
  const what = changed || quizzes
    ? `${changed} ${changed === 1 ? 'note' : 'notes'} brought up to date, ${quizzes} ${quizzes === 1 ? 'quiz' : 'quizzes'} made`
    : 'everything was already up to date'
  const filled = num(s.filled) ? `, ${num(s.filled)} empty ${num(s.filled) === 1 ? 'quiz' : 'quizzes'} given questions` : ''
  const off = num(s.emptyOff) ? `, ${num(s.emptyOff)} empty extra ${num(s.emptyOff) === 1 ? 'copy' : 'copies'} unpublished` : ''
  return `Last import ran ${how} on ${when}: ${what}${filled}${off}.`
}
