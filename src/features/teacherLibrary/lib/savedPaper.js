/**
 * What a saved test paper prints at its head. The saved copy often has no
 * school and no year, and the paper then read "YOUR SCHOOL NAME" and
 * "TOPIC TEST -".
 */

import { toDate } from './libraryCardLabels.js'

/** A line to write the school's name on. */
export const SCHOOL_LINE = '______________________________'

export function profileSchool(userProfile) {
  return String(userProfile?.school || userProfile?.schoolName || '').trim()
}

/** The paper with its school name and year filled in; nothing it states is changed. */
export function paperWithHeader(output, { school = '', savedAt = null } = {}) {
  if (!output || typeof output !== 'object') return output
  const header = output.header || {}
  const saved = toDate(savedAt)
  return {
    ...output,
    header: {
      ...header,
      schoolName: String(header.schoolName || '').trim() || String(school || '').trim() || SCHOOL_LINE,
      year: header.year || (saved || new Date()).getFullYear(),
    },
  }
}
