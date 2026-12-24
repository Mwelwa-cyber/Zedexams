/** Admin-only words, kept out of the banner's chunk. */
export const LOOKS = [
  ['info', 'Information (blue)'],
  ['warn', 'Warning (yellow)'],
  ['success', 'Good news (green)'],
]
export const AUDIENCES = [
  ['all', 'Everybody, visitors too'],
  ['learners', 'Learners'],
  ['teachers', 'Teachers'],
  ['admins', 'Admins only'],
]
export const lookLabel = (id) => (LOOKS.find(([k]) => k === id) || LOOKS[0])[1]
export const audienceLabel = (id) => (AUDIENCES.find(([k]) => k === id) || AUDIENCES[0])[1]

export function dayWords(day) {
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
}
