/**
 * src/utils/rosterImport.js
 *
 * Class-register roster bulk-import primitives. Pure module — no React,
 * no Firebase, no DOM — so the node test suite can import it directly.
 *
 * Responsibilities:
 *   1. Define the canonical roster CSV format teachers download as a template.
 *   2. Turn pasted/CSV text (and, via rosterXlsx.js, an .xlsx grid) into
 *      shape-checked, normalised roster entries with per-row errors/warnings
 *      the import modal can surface inline before committing.
 *
 * The official Class Register roster fields:
 *   learnerNumber, fullName, gender ('M'|'F'|'other'), parentPhone (optional),
 *   status ('active'|'transferred'|'inactive').
 *
 * Three input shapes are accepted, in order of preference:
 *   - HEADER mode  — first row names the columns (template download). Columns
 *     can be in any order and use friendly synonyms ("No.", "Pupil name", …).
 *   - POSITIONAL   — no header; columns map by position. A leading numeric
 *     column is treated as the learner number.
 *   - BARE NAMES   — one full name per line (the most common teacher paste).
 *     A leading "1." / "1)" / "1 -" numbering is stripped into learnerNumber.
 *
 * Excel paste arrives tab-separated; CSV upload arrives comma-separated. Both
 * funnel through rowsToRoster() once split into a string grid.
 */

import { parseCsv } from './csvQuizImport.js'
import { LEARNER_STATUS_VALUES } from './learnerStatus.js'

// ── Canonical CSV template ───────────────────────────────────────

export const ROSTER_HEADERS = [
  'learnerNumber',
  'admissionNumber',
  'fullName',
  'gender',
  'parentPhone',
  'admissionDate',
  'status',
]

const TEMPLATE_EXAMPLE_ROWS = [
  ['1', 'ADM-001', 'Mary Banda', 'F', '0977123456', '2026-01-12', 'active'],
  ['2', 'ADM-002', 'John Phiri', 'M', '', '2026-01-12', 'active'],
  ['3', 'ADM-003', 'Grace Mwale', 'F', '0966555444', '2026-05-04', 'transferred'],
]

function encodeCsvRow(values) {
  return values.map((v) => {
    const s = String(v ?? '')
    if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
      return `"${s.replace(/"/g, '""')}"`
    }
    return s
  }).join(',')
}

/** A download-ready CSV: header row + a few example learners. */
export function buildRosterCsvTemplate() {
  return [ROSTER_HEADERS, ...TEMPLATE_EXAMPLE_ROWS].map(encodeCsvRow).join('\n') + '\n'
}

/**
 * The class list as a CSV a teacher can keep, print or open in Excel.
 *
 * Same columns, in the same order, as the template above — so a downloaded
 * list can be edited and imported straight back without re-mapping anything.
 * Learners are written in the order given; the caller decides the order.
 */
export function buildRosterCsv(learners) {
  const rows = (Array.isArray(learners) ? learners : []).map((l, i) => [
    l?.learnerNumber || String(i + 1),
    l?.admissionNumber || '',
    l?.fullName || '',
    l?.gender || '',
    l?.parentPhone || '',
    l?.admissionDate || '',
    l?.status || 'active',
  ])
  return [ROSTER_HEADERS, ...rows].map(encodeCsvRow).join('\n') + '\n'
}

// ── Field normalisers ────────────────────────────────────────────

export const GENDERS = ['M', 'F', 'other']

/**
 * The enrolment-status vocabulary, owned by ./learnerStatus.js. Re-exported
 * here because the importer and the schema were written against this name; the
 * list itself is declared once, so widening it does not have to be remembered
 * in two files.
 */
export const ROSTER_STATUSES = LEARNER_STATUS_VALUES

/** M/Male/Boy → 'M'; F/Female/Girl → 'F'; explicit other → 'other'; blank → null. */
export function normalizeGender(raw) {
  const k = String(raw ?? '').trim().toLowerCase()
  if (!k) return null
  if (['m', 'male', 'boy', 'b'].includes(k)) return 'M'
  if (['f', 'female', 'girl', 'g'].includes(k)) return 'F'
  return 'other'
}

/**
 * One of LEARNER_STATUS_VALUES, from whatever a teacher wrote in the column;
 * blank → 'active'. An unrecognised word reads as 'active' rather than being
 * rejected: a class list is imported to get learners onto the register, and
 * the worst outcome of guessing here is a learner who is expected in class and
 * is not, which the teacher sees on the very first day and can correct.
 */
export function normalizeStatus(raw) {
  const k = String(raw ?? '').trim().toLowerCase()
  if (!k) return 'active'
  if (['active', 'present', 'enrolled', 'enroled', 'a'].includes(k)) return 'active'
  if (['transferred', 'transfer', 'moved', 'left', 't'].includes(k)) return 'transferred'
  if (['inactive', 'dropped', 'withdrawn', 'withdrew', 'absent', 'i', 'w'].includes(k)) return 'withdrawn'
  if (['graduated', 'graduate', 'completed', 'g'].includes(k)) return 'graduated'
  if (['deceased', 'died', 'late'].includes(k)) return 'deceased'
  return 'active'
}

/**
 * A date a teacher typed, as 'YYYY-MM-DD', or null.
 *
 * Zambian school paperwork is written day-first, so an ambiguous 03/04/2026 is
 * read as 3 April — the opposite of the JS Date default, which would silently
 * file a third of every class list under the wrong month. Only an unambiguous
 * ISO string (or a first component above 12) is read any other way.
 *
 * A bare five-digit number is how Excel stores a real date: days counted from
 * 30 December 1899, or from 1 January 1904 in a workbook that says so.
 */
export function normalizeAdmissionDate(raw, { date1904 = false } = {}) {
  const s = String(raw ?? '').trim()
  if (!s) return null
  const serial = /^(\d{5})(?:\.\d+)?$/.exec(s)
  if (serial) {
    const epoch = date1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30)
    const d = new Date(epoch + Number(serial[1]) * 86400000)
    return isoOrNull(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate())
  }
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
  if (iso) return isoOrNull(Number(iso[1]), Number(iso[2]), Number(iso[3]))
  const parts = /^(\d{1,4})[/.\-\s](\d{1,2})[/.\-\s](\d{2,4})$/.exec(s)
  if (!parts) return null
  const [, a, b, c] = parts
  // yyyy/mm/dd when the first component is a full year.
  if (a.length === 4) return isoOrNull(Number(a), Number(b), Number(c))
  const year = c.length === 2 ? 2000 + Number(c) : Number(c)
  // dd/mm/yyyy unless the first component cannot be a day-of-month.
  if (Number(a) > 12) return isoOrNull(year, Number(b), Number(a))
  return isoOrNull(year, Number(b), Number(a))
}

function isoOrNull(year, month, day) {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) return null
  if (!Number.isInteger(month) || month < 1 || month > 12) return null
  if (!Number.isInteger(day) || day < 1 || day > 31) return null
  const d = new Date(Date.UTC(year, month - 1, day))
  // Rejects 31 April rather than rolling it forward into May.
  if (d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) return null
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/**
 * An admission number as the school writes it, upper-cased with inner runs of
 * whitespace collapsed. Punctuation is KEPT — "ADM/2026/014" and "ADM-001" are
 * how Zambian schools actually number learners, and stripping it would make
 * two genuinely different learners compare equal.
 */
export function normalizeAdmissionNumber(raw) {
  const s = String(raw ?? '').trim().replace(/\s+/g, ' ').toUpperCase()
  return s ? s.slice(0, 40) : null
}

/** Keep a leading '+' and digits; collapse spaces. Returns null when empty. */
export function normalizePhone(raw) {
  const s = String(raw ?? '').trim()
  if (!s) return null
  const cleaned = s.replace(/[^\d+]/g, '')
  return cleaned || null
}

// ── Header detection + column mapping ────────────────────────────

// Admission number is matched BEFORE learner number, and learner number no
// longer answers to "Adm No." — the two are different facts about a learner
// (position in the list vs. the school's permanent identifier for them) and
// collapsing them meant a class list carrying both lost one of them. A file
// whose only numeric column is headed "Adm No." therefore lands in
// admissionNumber, which is where the register, the duplicate check and the
// printed page all look for it.
const HEADER_PATTERNS = {
  admissionNumber: /^(adm(ission)?\s*(no\.?|number|#)?|admission|reg(istration)?\s*(no\.?|number)?|pupil\s*(no\.?|number)|student\s*(no\.?|id)|nrc)$/i,
  learnerNumber: /^(learner\s*(no\.?|number)?|no\.?|sn|s\/n|#|number|index|position)$/i,
  fullName: /^(full\s*names?|names?|pupil|student|(pupil|learner|student)s?'?s?\s*(full\s*)?names?|names?\s*of\s*(the\s*)?(pupil|learner|student)s?)$/i,
  gender: /^(gender|sex|m\/f)$/i,
  parentPhone: /^(parent\s*phone|phone|contact|mobile|guardian(\s*phone)?|parent(\s*contact)?|cell)$/i,
  admissionDate: /^(admission\s*date|date\s*(of\s*)?admi(tted|ssion)|date\s*joined|joined(\s*on)?|enrol(l)?ed(\s*on)?)$/i,
  status: /^(status|state|enrol(l)?ment)$/i,
}

// Many schools keep the name in two or three columns. These are joined, in the
// order the sheet has them, so "Banda | Mary" comes in the way it is written.
const NAME_PART = /^(sur\s*name|(last|family|first|other|given|middle|fore|christian)\s*names?|initials?)$/i
const SURNAME = /^(sur\s*name|(last|family)\s*names?)$/i

/** How far down a sheet the headings can be, under the school and class name. */
const HEADER_SEARCH_ROWS = 8

/** "Learner’s Name (surname first)" → "Learner's Name", "Sex:" → "Sex". */
function headerToken(cell) {
  return String(cell ?? '').replace(/\(.*?\)/g, ' ').replace(/[’`]/g, "'").replace(/[:*]+\s*$/, '')
    .replace(/[_\s]+/g, ' ').trim()
}

/**
 * If a row looks like the headings, return { map, matched }: a
 * { field: colIndex } map and how many headings were known. A name kept in
 * several columns comes back as `nameParts: [colIndex, …]`. Null when no
 * heading was known.
 */
function detectHeaderMap(row) {
  if (!Array.isArray(row)) return null
  const map = {}
  let matched = 0
  const tokens = row.map(headerToken)
  const parts = tokens.flatMap((t, i) => (NAME_PART.test(t) ? [i] : []))
  tokens.forEach((token, i) => {
    if (parts.includes(i)) return
    for (const [field, re] of Object.entries(HEADER_PATTERNS)) {
      if (map[field] == null && re.test(token)) {
        map[field] = i
        matched += 1
        break
      }
    }
  })
  // "Name | Surname": the plain Name column is the first name here.
  const plainName = map.fullName != null && /^names?$/i.test(tokens[map.fullName])
  if (parts.length && (map.fullName == null || (plainName && parts.every((i) => SURNAME.test(tokens[i]))))) {
    map.nameParts = [...parts, ...(map.fullName != null ? [map.fullName] : [])].sort((a, b) => a - b)
    delete map.fullName
  }
  matched += parts.length
  // A column headed only "Learner" holds the names, unless another one does.
  const learner = tokens.findIndex((t) => /^learners?$/i.test(t))
  if (learner >= 0 && map.fullName == null && !map.nameParts) {
    if (map.learnerNumber === learner) delete map.learnerNumber
    else matched += 1
    map.fullName = learner
  }
  return matched ? { map, matched } : null
}

const hasName = (map) => map.fullName != null || map.nameParts != null

/**
 * Find the headings. Returns { map, dataFrom } or null.
 *
 * The first row counts as headings as soon as one of them is known, so a row
 * reading "Surname, Sex, No." is never read as a learner. Lower down, under a
 * school name and a class name, it takes a name column and one more heading.
 * When no heading names the learners' column, it is the one that reads like
 * people's names.
 */
function findHeader(rows) {
  const first = detectHeaderMap(rows[0])
  if (first && hasName(first.map)) return { map: first.map, dataFrom: 1 }
  for (let i = 1; i < Math.min(rows.length, HEADER_SEARCH_ROWS); i += 1) {
    const found = detectHeaderMap(rows[i])
    if (found && found.matched >= 2 && hasName(found.map)) return { map: found.map, dataFrom: i + 1 }
  }
  if (!first || rows.length < 2) return null
  const taken = new Set(Object.values(first.map))
  const nameLike = (col) => rows.slice(1).filter((r) => /\p{L}{2,}/u.test(r[col] ?? '') && !/\d/.test(r[col])).length
  let best = null
  for (let col = 0; col < rows.reduce((m, r) => Math.max(m, r.length), 0); col += 1) {
    const score = taken.has(col) ? 0 : nameLike(col)
    if (score > (best?.score ?? 0)) best = { col, score }
  }
  return best ? { map: { ...first.map, fullName: best.col }, dataFrom: 1 } : null
}

/** Heuristic mapping when there is no header row. */
function inferPositionalMap(grid) {
  const maxCols = grid.reduce((m, r) => Math.max(m, r.length), 0)
  if (maxCols <= 1) return { fullName: 0 }
  // If the first column is numeric on most rows, treat it as the number.
  const numericFirst = grid.filter((r) => /^\d+$/.test(String(r[0] ?? '').trim())).length
  const firstIsNumber = numericFirst >= Math.ceil(grid.length / 2)
  return firstIsNumber
    ? { learnerNumber: 0, fullName: 1, gender: 2, parentPhone: 3, status: 4 }
    : { fullName: 0, gender: 1, parentPhone: 2, status: 3 }
}

// ── Row → entry ──────────────────────────────────────────────────

// "1. Mary Banda" / "1) Mary" / "1 - Mary" / "1  Mary" → { number:'1', name:'Mary…' }
const LEADING_NUMBER_RE = /^\s*(\d{1,4})\s*[.)\-:]?\s+(.+)$/

function cellAt(cells, idx) {
  if (idx == null) return ''
  return String(cells[idx] ?? '').trim()
}

/**
 * Convert one parsed row (string[]) into a preview entry. Never throws.
 * `bareName` = single-column mode, where a leading number is split off the
 * name. Returns { entry, status:'ok'|'warning'|'error', errors[], warnings[] }.
 */
export function rowToRosterEntry(cells, mapping, { bareName = false, date1904 = false } = {}) {
  const errors = []
  const warnings = []

  let learnerNumber = cellAt(cells, mapping.learnerNumber)
  // One name of the two is still a learner; the review is where it is completed.
  let fullName = mapping.nameParts
    ? mapping.nameParts.map((i) => cellAt(cells, i)).filter(Boolean).join(' ')
    : cellAt(cells, mapping.fullName)

  if (bareName && !learnerNumber) {
    const m = LEADING_NUMBER_RE.exec(fullName)
    if (m) {
      learnerNumber = m[1]
      fullName = m[2].trim()
    }
  }

  if (!fullName) errors.push('Full name is required')

  const genderRaw = cellAt(cells, mapping.gender)
  const gender = normalizeGender(genderRaw)
  if (genderRaw && gender === 'other' && !['other', 'o'].includes(genderRaw.toLowerCase())) {
    warnings.push(`Unrecognised gender "${genderRaw}" — saved as "other"`)
  }

  const parentPhone = normalizePhone(cellAt(cells, mapping.parentPhone))
  const status = normalizeStatus(cellAt(cells, mapping.status))
  const admissionNumber = normalizeAdmissionNumber(cellAt(cells, mapping.admissionNumber))

  const admissionDateRaw = cellAt(cells, mapping.admissionDate)
  const admissionDate = normalizeAdmissionDate(admissionDateRaw, { date1904 })
  // A date we could not read is reported, never guessed at — an admission date
  // is what decides which register days show N/A for this learner.
  if (admissionDateRaw && !admissionDate) {
    warnings.push(`Admission date "${admissionDateRaw}" could not be read — left blank`)
  }

  const entry = {
    learnerNumber: learnerNumber || '',
    admissionNumber,
    fullName,
    gender,
    parentPhone,
    admissionDate,
    status,
  }
  const computedStatus = errors.length ? 'error' : (warnings.length ? 'warning' : 'ok')
  return { entry, status: computedStatus, errors, warnings }
}

// ── Grid → preview rows ──────────────────────────────────────────

/**
 * Turn a raw string grid (already split into rows × cells) into preview rows.
 * Used by both the text path (parseRosterText) and the .xlsx path
 * (rosterXlsx.js → here) so the mapping + validation live in one place.
 */
export function rowsToRoster(grid, { date1904 = false } = {}) {
  const cleaned = (Array.isArray(grid) ? grid : [])
    .map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '').trim()) : []))
    .filter((r) => r.some((c) => c !== ''))

  if (cleaned.length === 0) {
    return { headerDetected: false, rows: [], summary: { total: 0, ok: 0, warning: 0, error: 0 } }
  }

  const header = findHeader(cleaned)
  let mapping
  let dataRows
  let bareName = false
  if (header) {
    mapping = header.map
    dataRows = cleaned.slice(header.dataFrom)
  } else {
    mapping = inferPositionalMap(cleaned)
    dataRows = cleaned
    bareName = mapping.fullName === 0 && mapping.learnerNumber == null
      && cleaned.every((r) => r.length <= 1)
  }

  const rows = dataRows.map((cells, i) => ({
    index: i + 1,
    raw: cells,
    ...rowToRosterEntry(cells, mapping, { bareName, date1904 }),
  }))

  const summary = { total: rows.length, ok: 0, warning: 0, error: 0 }
  rows.forEach((r) => { summary[r.status] += 1 })

  return { headerDetected: Boolean(header), rows, summary }
}

/**
 * Parse pasted text or uploaded CSV. Excel paste is tab-separated; CSV is
 * comma-separated (RFC 4180 via parseCsv); a plain list is one name per line.
 */
export function parseRosterText(text) {
  const normalised = String(text ?? '').replace(/\r\n?/g, '\n').replace(/\s+$/, '')
  if (!normalised.trim()) {
    return { headerDetected: false, rows: [], summary: { total: 0, ok: 0, warning: 0, error: 0 } }
  }
  const hasTab = normalised.includes('\t')
  const grid = hasTab
    ? normalised.split('\n').map((line) => line.split('\t'))
    : parseCsv(normalised)
  return rowsToRoster(grid)
}

/** Convenience for callers that only want the committable entries. */
export function validRosterEntries(parsed) {
  return parsed.rows.filter((r) => r.status !== 'error').map((r) => r.entry)
}

// ── Duplicate detection ──────────────────────────────────────────

/**
 * Normalised key for duplicate detection: trimmed, inner whitespace collapsed,
 * lower-cased — so "  Mary   Banda " and "mary banda" match.
 */
export function rosterNameKey(name) {
  return String(name ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
}

/**
 * List numbers for learners joining a class that already has some.
 *
 * A second page or message usually starts again at 1, so its "1." is not the
 * class's number 1. When any number brought in is already someone's, the new
 * learners carry on after the last number in the class. A list that already
 * carries on (5, 6, 7 after 1 to 4) keeps the numbers it came with.
 *
 * `takenNumbers` are the numbers the class shows now.
 */
export function continueListNumbers(entries, takenNumbers = []) {
  const taken = new Set(takenNumbers.map((n) => String(n ?? '').trim()).filter(Boolean))
  if (!entries.some((e) => taken.has(String(e?.learnerNumber ?? '').trim()))) return entries
  let last = Math.max(0, ...[...taken].map(Number).filter(Number.isFinite))
  return entries.map((e) => {
    if (!String(e?.learnerNumber ?? '').trim()) return e
    last += 1
    return { ...e, learnerNumber: String(last) }
  })
}

/**
 * Split incoming entries into the genuinely-new ones vs. duplicates of the
 * existing roster (or of each other within the same import). A duplicate is an
 * exact account match (same linkedUid) OR an exact normalised-name match.
 * `existing` is the current roster as [{ fullName, linkedUid }].
 *
 * Name matching can in theory drop a legitimate namesake, but re-importing a
 * class list silently DOUBLING every learner is the far more common and
 * damaging failure — and the duplicate count is surfaced to the teacher, so a
 * real namesake can be re-added by hand.
 *
 * Returns { fresh, duplicates } where `duplicates` is a count.
 */
export function partitionNewRosterEntries(entries, existing = []) {
  const seenNames = new Set()
  const seenUids = new Set()
  const seenAdmission = new Set()
  for (const e of (Array.isArray(existing) ? existing : [])) {
    const k = rosterNameKey(e?.fullName)
    if (k) seenNames.add(k)
    if (e?.linkedUid) seenUids.add(e.linkedUid)
    const adm = normalizeAdmissionNumber(e?.admissionNumber)
    if (adm) seenAdmission.add(adm)
  }
  const fresh = []
  let duplicates = 0
  for (const entry of (Array.isArray(entries) ? entries : [])) {
    const uid = entry?.linkedUid || null
    const nameKey = rosterNameKey(entry?.fullName)
    // An admission number is the school's own identifier, so it is the
    // strongest signal available here — two rows carrying the same one are the
    // same learner even when the name was spelled differently on each page.
    const adm = normalizeAdmissionNumber(entry?.admissionNumber)
    const isDup = (uid && seenUids.has(uid))
      || (adm && seenAdmission.has(adm))
      || (nameKey && seenNames.has(nameKey))
    if (isDup) { duplicates += 1; continue }
    if (uid) seenUids.add(uid)
    if (nameKey) seenNames.add(nameKey)
    if (adm) seenAdmission.add(adm)
    fresh.push(entry)
  }
  return { fresh, duplicates }
}
