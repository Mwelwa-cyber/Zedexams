/**
 * Which parse result belongs to which upload on /admin/curriculum/replace.
 * Pure, so it tests under plain node (`test:curriculum-upload-status`).
 *
 * The server keeps ONE status document per version and filename, so while a
 * corrected workbook is uploading, the document still describes the previous
 * one. Each upload therefore remembers the stamp the document carried before
 * it (`priorStamp`), and a result counts only once the stamp has moved. Two
 * server stamps are compared, never the browser's clock.
 */

/** The status document's `updatedAt` in ms, or null when there is none. */
export function statusStamp(row) {
  const at = row?.updatedAt
  if (typeof at?.toMillis === 'function') return at.toMillis()
  if (typeof at?.seconds === 'number') return at.seconds * 1000
  return null
}

/** The stamp for one filename in a list of status rows. */
export function stampForFile(rows, filename) {
  return statusStamp((rows || []).find((r) => r.filename === filename))
}

/** One upload row with the server's parse result folded in, when it is its own. */
export function mergeUploadStatus(upload, row) {
  // Still sending, or the sending itself failed: the document is about an
  // earlier file.
  if (upload.status === 'uploading' || upload.status === 'error') return upload
  if (!row || statusStamp(row) === (upload.priorStamp ?? null)) return upload
  return {
    ...upload,
    ...readStatus(row),
    topicCount: typeof row.topicCount === 'number' ? row.topicCount : upload.topicCount,
    warnings: Array.isArray(row.warnings) ? row.warnings : [],
  }
}

/** The server's own words for a file, as one of parsing / parsed / error. */
function readStatus(row) {
  if (row.status === 'parsing') return { status: 'parsing', error: null }
  if (row.status !== 'parsed') return { status: 'error', error: row.error || row.warnings?.[0] || 'The file could not be read.' }
  // Read to the end and nothing found is a file that did not work. A term-plan
  // workbook has no topics but does have pacing rows, so it counts as read.
  if (row.topicCount === 0 && !row.pacingEntryCount) {
    return { status: 'error', error: row.warnings?.[0] || 'No topics were found in this file.' }
  }
  return { status: 'parsed', error: null }
}

// The server gives up on one workbook after nine minutes. A file still marked
// as being read long after that stopped part-way, and must not hold everything
// up for ever. Coarse on purpose: this is the one place a browser clock is read.
const STUCK_AFTER_MS = 30 * 60 * 1000

/**
 * Every file of this syllabus: the ones sent in this visit, then the ones the
 * server remembers from earlier visits. Without the second half a file that
 * failed yesterday is simply not on the page today.
 */
export function syllabusFiles(uploads, rows, nowMs = Date.now()) {
  const saved = new Map((rows || []).map((r) => [r.filename, r]))
  // Sent twice in one visit: only the last one says how the file stands.
  const latest = new Map((uploads || []).map((u) => [u.filename, u]))
  const now = [...latest.values()].map((u) => mergeUploadStatus(u, saved.get(u.filename)))
  const earlier = [...saved.values()]
    .filter((r) => r.filename && !latest.has(r.filename))
    .map((r) => {
      const stamp = statusStamp(r)
      const stuck = r.status === 'parsing' && stamp != null && nowMs - stamp > STUCK_AFTER_MS
      return {
        id: r.id || r.filename,
        filename: r.filename,
        topicCount: typeof r.topicCount === 'number' ? r.topicCount : null,
        warnings: Array.isArray(r.warnings) ? r.warnings : [],
        ...(stuck ? { status: 'error', error: 'Reading stopped part-way. Send the file again.' } : readStatus(r)),
      }
    })
  return [...now, ...earlier]
}

/**
 * The new syllabus against the one in use. `present` is null when it could not
 * be counted, which is a reason to be MORE careful, never less.
 *
 * @returns {{missing: string[], failed: string[], smaller: boolean|null, complete: boolean}}
 */
export function compareSyllabi({ present, next, files }) {
  const failed = (files || []).filter((f) => f.status === 'error').map((f) => f.filename)
  if (!present?.topicCount) return { missing: [], failed, smaller: null, complete: false }
  const missing = Object.keys(present.bySubject || {}).filter((s) => !next?.bySubject?.[s]).sort()
  const smaller = (next?.topicCount || 0) < present.topicCount
  return { missing, failed, smaller, complete: !failed.length && !missing.length && !smaller }
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/** A stored version code as a name to read: `cbc-kb-2026-04-seed` → "April 2026". */
export function syllabusName(version) {
  const dated = /^cbc-kb-(\d{4})-(\d{2})(?:-(.+))?$/.exec(String(version || ''))
  if (dated && MONTHS[Number(dated[2]) - 1]) {
    const rest = dated[3] && dated[3] !== 'seed' ? ` ${dated[3].replace(/-/g, ' ')}` : ''
    return `${MONTHS[Number(dated[2]) - 1]} ${dated[1]}${rest}`
  }
  const words = String(version || '').replace(/-+/g, ' ').trim()
  return words ? words[0].toUpperCase() + words.slice(1) : 'Unknown'
}

/** What the admin types as a name, as the code it is stored under. */
export function versionFromName(name) {
  return String(name || '').trim().toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, '-').replace(/-{2,}/g, '-').replace(/^[-_.]+|-+$/g, '')
    .slice(0, 80)
}
