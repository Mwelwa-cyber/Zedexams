/**
 * Hand the operator the credentials CSV.
 *
 * The DOM half of the export; the text half is `lib/demoTrialsCore.js`, which
 * is where the column contract lives and where it is tested.
 *
 * An anchor click rather than `src/utils/saveBlob.js`: that one exists to keep
 * filenames on Android, and this panel is only used on the website.
 */

import { toCredentialsCsv, credentialsFilename } from '../lib/demoTrialsCore'

export function downloadCredentialsCsv(rows) {
  const blob = new Blob([toCredentialsCsv(rows)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = credentialsFilename()
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
