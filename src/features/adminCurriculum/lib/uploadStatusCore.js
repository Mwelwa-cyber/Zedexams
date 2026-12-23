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
    status: row.status === 'parsed' || row.status === 'error' ? row.status : 'parsing',
    topicCount: typeof row.topicCount === 'number' ? row.topicCount : upload.topicCount,
    error: row.status === 'error' ? (row.error || 'Parser failed.') : upload.error,
    warnings: Array.isArray(row.warnings) ? row.warnings : [],
  }
}
