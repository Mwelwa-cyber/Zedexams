/**
 * A typed mark. A mark that can't be right is never changed for the teacher: it
 * stays as typed, is shown as a problem, and is left out of every total and file.
 */

/** @returns {{ value: number|null, problem: string }} */
export function readMark(typed, max) {
  const raw = String(typed ?? '').trim()
  if (raw === '') return { value: null, problem: '' }
  if (!/^\d+$/.test(raw)) return { value: null, problem: 'Whole marks only' }
  const value = Number(raw)
  if (value > max) return { value: null, problem: `More than ${max}` }
  return { value, problem: '' }
}

/** What to keep in the sheet for a typed mark: a number, or the text as typed. */
export function storedMark(typed, max) {
  const { value } = readMark(typed, max)
  if (value !== null) return value
  return String(typed ?? '').trim() === '' ? undefined : String(typed)
}

/** Only the marks that count, for totals, the saved copy and the downloads. */
export function goodMarks(marks, columns) {
  const out = {}
  for (const c of columns) {
    const { value } = readMark(marks?.[c.key], c.max)
    if (value !== null) out[c.key] = value
  }
  return out
}

export const hasMarks = (pupil) => Object.keys(pupil?.marks || {}).length > 0

/** "Pupil 6" for a row with marks and no name, so its marks are not dropped. */
export function rowName(pupil, index) {
  const name = String(pupil?.name || '').trim()
  return name || (hasMarks(pupil) ? `Pupil ${index + 1}` : '')
}

export const isStandInName = (name) => /^Pupil \d+$/.test(String(name || '').trim())

const sameName = (a, b) => a.trim().toLowerCase().replace(/\s+/g, ' ') === b.trim().toLowerCase().replace(/\s+/g, ' ')

/** Add a class's learners to a sheet. Rows with work in them stay as they are. */
export function addClassNames(pupils, entries) {
  const kept = pupils.filter((p) => String(p.name || '').trim() || hasMarks(p))
  const added = entries
    .map((e) => ({ id: `p-${e.id}`, name: e.fullName || '', marks: {} }))
    .filter((n) => n.name.trim() && !kept.some((p) => p.id === n.id || sameName(p.name || '', n.name)))
  return { pupils: [...kept, ...added], added: added.length }
}
