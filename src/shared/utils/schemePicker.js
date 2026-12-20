/**
 * Saved-scheme picker options — shared by the Weekly Forecast and Record of
 * Work studios ("Saved scheme" dropdown).
 *
 * The library holds every scheme a teacher ever saved, across grades and
 * subjects, and two schemes for the same class/subject/term print the same
 * title. So the picker:
 *   - shows only schemes for the chosen grade (and subject, matched by the
 *     CANONICAL subject key so "Science" and "Integrated Science" agree);
 *   - falls back to every scheme when none match (never an empty picker), and
 *     offers "show all" when it is filtering;
 *   - lists the newest first;
 *   - adds the saved date + 24-hour time to each label, and " (2)", " (3)" …
 *     when two labels would still read the same.
 *
 * Pure (no Firebase / DOM) so it unit-tests with vitest. The studio passes in
 * its own title function (titleForGeneration lives beside the Firestore code).
 */

import { toKbSubjectKey } from './paperTaxonomy.js'
import { studioLabelToKbGrade } from './curriculumSelectorConstants.js'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** Milliseconds for a Firestore Timestamp, Date, ISO string or number (0 if unknown). */
export function toMillis(t) {
  if (!t) return 0
  if (typeof t.toDate === 'function') {
    const d = t.toDate()
    return d instanceof Date && Number.isFinite(d.getTime()) ? d.getTime() : 0
  }
  if (typeof t.seconds === 'number') return t.seconds * 1000
  const n = t instanceof Date ? t.getTime() : new Date(t).getTime()
  return Number.isFinite(n) ? n : 0
}

/** When the scheme was last saved (updatedAt, else createdAt), in ms. */
export function schemeSavedMs(gen) {
  return toMillis(gen?.updatedAt) || toMillis(gen?.createdAt)
}

/** "20 Dec, 08:05" — local day, short month, 24-hour clock. '' when unknown. */
export function formatSavedStamp(ms) {
  if (!ms) return ''
  const d = new Date(ms)
  if (!Number.isFinite(d.getTime())) return ''
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${hh}:${mm}`
}

/** The scheme's grade as a KB code ('G4'), from its inputs or printed header. */
export function schemeGradeOf(gen) {
  const out = gen?.output || {}
  const raw = String(gen?.inputs?.grade || out.header?.class || out.header?.grade || '').trim()
  return raw ? studioLabelToKbGrade(raw) : ''
}

/** The scheme's canonical subject key ('integrated_science'). */
export function schemeSubjectKeyOf(gen) {
  const out = gen?.output || {}
  return toKbSubjectKey(String(gen?.inputs?.subject || out.header?.subject || '').trim())
}

/**
 * The picker's options.
 *
 * @param {Array} schemes              saved scheme generations
 * @param {object} opts
 * @param {string} [opts.grade]        chosen grade (any shape: 'G4', 'Grade 4', '4')
 * @param {string} [opts.subject]      chosen subject (slug or label, any spelling)
 * @param {boolean} [opts.showAll]     teacher asked to see every scheme
 * @param {string} [opts.selectedId]   the current pick — always kept in the list
 * @param {(gen) => string} opts.titleFor  printed title for a scheme
 * @returns {{ options: Array<{id:string,label:string}>, matchCount:number,
 *             totalCount:number, filtering:boolean, noMatches:boolean }}
 *   filtering — the list is narrowed to the chosen class (offer "show all")
 *   noMatches — a class was chosen but no scheme matches, so all are shown
 */
export function buildSchemePickerOptions(schemes, {
  grade = '', subject = '', showAll = false, selectedId = '', titleFor = () => 'Scheme of Work',
} = {}) {
  const list = (Array.isArray(schemes) ? schemes : []).filter((s) => s && s.id)
  const sorted = [...list].sort((a, b) => schemeSavedMs(b) - schemeSavedMs(a))

  const wantGrade = String(grade || '').trim() ? studioLabelToKbGrade(String(grade).trim()) : ''
  const wantSubject = toKbSubjectKey(String(subject || '').trim())
  const hasCriteria = Boolean(wantGrade || wantSubject)
  const matches = (s) =>
    (!wantGrade || schemeGradeOf(s) === wantGrade) &&
    (!wantSubject || schemeSubjectKeyOf(s) === wantSubject)

  const matching = hasCriteria ? sorted.filter(matches) : sorted
  const noMatches = hasCriteria && matching.length === 0
  const filtering = hasCriteria && !showAll && !noMatches && matching.length < sorted.length
  const shown = filtering
    ? sorted.filter((s) => matches(s) || s.id === selectedId)
    : sorted

  const seen = new Map()
  const options = shown.map((s) => {
    const title = String(titleFor(s) || 'Scheme of Work').replace(/\s+/g, ' ').trim()
    const stamp = formatSavedStamp(schemeSavedMs(s))
    const base = stamp ? `${title} · ${stamp}` : title
    const n = (seen.get(base) || 0) + 1
    seen.set(base, n)
    return { id: s.id, label: n > 1 ? `${base} (${n})` : base }
  })

  return {
    options,
    matchCount: hasCriteria ? matching.length : sorted.length,
    totalCount: sorted.length,
    filtering,
    noMatches,
  }
}

/**
 * The scheme's periods per week as a number (6 from "6 periods × 40 minutes"),
 * or 0 when the scheme doesn't say.
 */
export function schemePeriodsPerWeek(gen) {
  const out = gen?.output || {}
  const raw = out.header?.periodsPerWeek ?? gen?.inputs?.periodsPerWeek ?? ''
  if (typeof raw === 'number') return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0
  const m = String(raw).match(/\d+/)
  const n = m ? Number(m[0]) : 0
  return n > 0 ? n : 0
}
