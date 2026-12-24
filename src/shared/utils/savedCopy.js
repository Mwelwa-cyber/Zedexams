/**
 * Comparing a hand-built document's draft with its copy in My Library. Pure.
 */

const typed = (v) => String(v ?? '').trim()
const filledPairs = (map) => Object.entries(map || {})
  .map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : typed(v)])
  .filter(([, v]) => v !== '')
  .sort(([a], [b]) => (a < b ? -1 : 1))
const pupilRows = (list) => (Array.isArray(list) ? list : [])
  .filter((p) => typed(p?.name))
  .map((p) => [typed(p.name), filledPairs(p.marks)])

/**
 * Is the library document already as new as this draft? The studios save to the
 * library by themselves, and that draft is not unfinished work. Only the types
 * compared here can answer yes; anything else stays listed.
 */
export function savedCopyIsAsNew(payload, output) {
  if (!payload || !output || typeof output !== 'object') return false
  const [draftHead, savedHead] = [payload.header || {}, output.header || {}]
  if (['school', 'className', 'year', 'term'].some((k) => typed(draftHead[k]) !== typed(savedHead[k]))) return false
  if (Array.isArray(payload.pupils) && Array.isArray(output.pupils)) {
    return JSON.stringify(pupilRows(payload.pupils)) === JSON.stringify(pupilRows(output.pupils))
  }
  if (payload.statuses && output.statuses) {
    return JSON.stringify(filledPairs(payload.statuses)) === JSON.stringify(filledPairs(output.statuses))
  }
  return false
}
