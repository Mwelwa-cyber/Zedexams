/**
 * Library classification helpers.
 *
 * The studios save artifacts using the *internal* shorthand from
 * `src/utils/teacherTools.js` — grade like 'G4', subject like 'mathematics'.
 * The library architecture (see `src/config/library.js`) uses the canonical
 * academic names — 'Grade 4', 'Mathematics'. These helpers translate
 * between the two so we can attach a `library` map to every saved doc
 * without forcing every studio form to switch its underlying value type.
 */

import {
  LIBRARY_SECTION_BY_ID,
  LIBRARY_TYPES,
  SYLLABUS_TYPES,
  TERMS,
  buildLibraryCoords,
  getSubjectsForGradeForm,
} from '../config/library.js'
import { cleanSubjectName } from '../shared/utils/subjectName.js'
import { paperGradeLabel, toKbSubjectKey } from '../shared/utils/paperTaxonomy.js'
import { MOE_CALENDAR } from './moeCalendar.js'
import { resolveTeachingContext } from './calendarResolver.js'

/* ── Grade / Form translation ────────────────────────────────── */

// Which syllabus an internal 'G#' code belongs to when the caller gives no
// explicit hint. Grade 7 has no CBC equivalent (CBC primary ends at Grade 6),
// so it defaults to the old OBC curriculum; everything else defaults to CBC —
// the internal secondary codes ('G8'…'G12') map onto CBC Forms 1–4 to preserve
// the long-standing library convention. An explicit `syllabusHint` always wins.
function defaultSyllabusForGradeNumber(n) {
  return n === 7 ? SYLLABUS_TYPES.OBC : SYLLABUS_TYPES.CBC
}

// Every spelling of an early-childhood year → its library folder. The folder
// labels are the `value`s in GRADE_FORMS[CBC] (src/config/library.js); the
// spellings are what the studios actually send. Lower-cased keys.
const ECE_SPELLINGS = {
  nursery: 'Nursery',
  ece_n: 'Nursery',
  'nursery class': 'Nursery',
  // Pre-dates the Nursery/Reception split and spans both years; folds onto the
  // younger one so content is pitched down rather than up.
  ece: 'Nursery',
  reception: 'Reception',
  ece_r: 'Reception',
  'reception class': 'Reception',
}

// Which syllabus an *academic* 'Grade N' label belongs to with no hint. CBC
// never labels its upper grades "Grade 7"…"Grade 12" — it uses Forms 1–4 — so
// an academic "Grade 7" or higher can only be OBC (which numbers grades 1–12).
// Grades 1–6 exist in both, so they default to CBC (the current curriculum).
function defaultSyllabusForAcademicGrade(n) {
  return n >= 7 ? SYLLABUS_TYPES.OBC : SYLLABUS_TYPES.CBC
}

// A grade *number* + its resolved syllabus → the academic grade/form label.
//
//   • OBC keeps its literal grade number all the way up (Grade 7 … Grade 12).
//   • CBC primary stays Grades 1–6; Grades 8–12 are the secondary Forms 1–4
//     (secondary now lives inside CBC — the standalone Secondary root was
//     removed). Grade 7 has no CBC slot, so it stays a literal 'Grade 7'.
//
// This is the crux of the CBC-vs-OBC fix: the same internal id ('G10') resolves
// to 'Grade 10' under OBC but 'Form 3' under CBC — so a plan the teacher built
// for OBC no longer lands in a CBC folder.
const CBC_SECONDARY_FORM = { 8: 'Form 1', 9: 'Form 2', 10: 'Form 3', 11: 'Form 4', 12: 'Form 4' }

function gradeFormForNumber(n, syllabus) {
  if (syllabus === SYLLABUS_TYPES.OBC) return `Grade ${n}`
  if (n <= 7) return `Grade ${n}`
  return CBC_SECONDARY_FORM[n] || `Grade ${n}`
}

/**
 * Resolve a `{ syllabus, gradeForm }` pair from any incoming grade hint.
 *
 * Accepts the internal shorthand ('G4', 'F1', 'ECE_N') as well as the academic
 * form ('Grade 4', 'Form 1'). When the caller passes a `syllabusHint` (the
 * curriculum the teacher actually chose in the studio) it is authoritative —
 * both for the returned `syllabus` AND for how a grade number maps to its
 * academic label, because OBC and CBC number their upper grades differently.
 */
export function resolveGradeForm(grade, syllabusHint) {
  if (!grade) return { syllabus: syllabusHint || null, gradeForm: null }
  const raw = String(grade).trim()

  // ECE. Both spellings the app produces resolve to the same folder: the
  // studio's dropdown value ('Nursery' / 'Reception', see CBC_GRADES in
  // LessonDetailsForm.jsx) and the stored ladder code ('ECE_N' / 'ECE_R', see
  // storedValueForRung in src/config/educationLevels.js). Neither used to:
  // 'Nursery' matched none of the patterns below and fell through to
  // gradeForm: null — the Unsorted pile — while 'ECE_N' resolved to 'Grade 1',
  // filing early-childhood work into a primary folder where it looked
  // correctly sorted. A bare 'ECE' predates the Nursery/Reception split and
  // folds onto Nursery, matching LEGACY_LEVEL_ALIASES in canonicalEducation.js.
  // ECE exists in CBC only, so an OBC hint cannot pull these into an OBC
  // folder — there is no such folder to pull them into.
  const ece = ECE_SPELLINGS[raw.toLowerCase()]
  if (ece) return { syllabus: SYLLABUS_TYPES.CBC, gradeForm: ece }

  // Already-academic labels are kept verbatim — the caller has already chosen
  // the exact label, so we never re-map 'Grade 10' into a Form here.
  const acadForm = raw.match(/^Form\s+(\d+)$/i)
  if (acadForm) {
    return { syllabus: syllabusHint || SYLLABUS_TYPES.CBC, gradeForm: `Form ${acadForm[1]}` }
  }
  const acadGrade = raw.match(/^Grade\s+(\d+)$/i)
  if (acadGrade) {
    const n = Number(acadGrade[1])
    return { syllabus: syllabusHint || defaultSyllabusForAcademicGrade(n), gradeForm: `Grade ${n}` }
  }

  // Internal 'F1' code → CBC Form.
  const codeForm = raw.match(/^F(\d+)$/i)
  if (codeForm) {
    return { syllabus: syllabusHint || SYLLABUS_TYPES.CBC, gradeForm: `Form ${codeForm[1]}` }
  }
  // Internal 'G4' code → syllabus-aware number mapping (the CBC/OBC crux).
  const codeGrade = raw.match(/^G(\d+)$/i)
  if (codeGrade) {
    const n = Number(codeGrade[1])
    const syllabus = syllabusHint || defaultSyllabusForGradeNumber(n)
    return { syllabus, gradeForm: gradeFormForNumber(n, syllabus) }
  }

  return { syllabus: syllabusHint || null, gradeForm: null }
}

/**
 * The `{ grade, syllabusHint }` a saved assessment paper files under.
 *
 * A paper on the 2013 syllabus belongs in the OBC folders, which keep the grade
 * NUMBER all the way up — so its level goes in as the internal code, which is
 * mapped per syllabus ('G8' → 'Grade 8'), not as the Form it is printed with.
 * Every other paper files as it always has.
 */
export function assessmentLibraryGrade(grade, framework) {
  if (!grade) return { grade: null }
  if (!['2013', 'obc', 'previous'].includes(String(framework || '').toLowerCase())) {
    return { grade: paperGradeLabel(grade) }
  }
  const number = String(grade).trim().match(/^(?:G|Grade\s+)?(\d+)$/i)
  return {
    grade: number ? `G${number[1]}` : paperGradeLabel(grade),
    syllabusHint: SYLLABUS_TYPES.OBC,
  }
}

/* ── Subject translation ─────────────────────────────────────── */

// A subject reaches this file in three shapes, and the library has to file all
// three into the SAME folder:
//
//   • an internal id            'integrated_science'      (most studios)
//   • a folder label            'Integrated Science'      (already filed)
//   • a raw syllabus key        'Science Syllabus (Grades 4-6)'
//                               'Lower Primary Syllabi (Grades 1-3)::Grade 1 - English Language'
//                                                         (Lesson Plan Studio)
//
// The third was never translated: it matched nothing below, so it was stored
// as it came and the library showed it as a grey folder of its own beside the
// real, empty "Integrated Science" one. Every subject the Lesson Plan Studio
// offers arrived that way.
//
// So all three are reduced to one slug first — the same reduction the shared
// curriculum selector uses (subjectSlugOf) — and the folder is found by slug.

function subjectSlug(value) {
  return toKbSubjectKey(cleanSubjectName(value))
}

// A subject's own name, for the slugs whose name is not just the slug
// title-cased. Used when the grade has no folder for it at all.
const OWN_LABEL = {
  english:                  'English Language',
  literacy:                 'Literacy and Language',
  cinyanja:                 'Zambian Language',
  numeracy:                 'Mathematics and Science',
  mathematics_ii:           'Additional Mathematics',
  travel_tourism:           'Travel and Tourism',
  religious_education_2044: 'Religious Education',
  religious_education_2046: 'Religious Education',
}

// Where a subject files when the grade has no folder under its own name, in
// order of preference. Tried only AFTER the grade's own folders, so Biology
// lands in "Biology" wherever that folder exists and folds into "Integrated
// Science" only where it does not — it used to fold unconditionally, which sent
// Forms 3–4 Biology to a folder those forms do not have.
const FOLDER_ALIASES = {
  literacy:                      ['Literacy and Language'],
  cinyanja:                      ['Zambian Language'],
  environmental_science:         ['Integrated Science'],
  biology:                       ['Integrated Science'],
  integrated_science:            ['Science'],
  civic_education:               ['Social Studies'],
  physical_education:            ['Expressive Arts'],
  // The reverse of the two folds above, for documents ALREADY stored under the
  // folded name in a grade that has no such folder: senior-secondary Civic
  // Education was stored as "Social Studies" and Physical Education as
  // "Expressive Arts", and nothing else at those grades produced either name.
  social_studies:                ['Civic Education'],
  expressive_arts:               ['Physical Education'],
  religious_education_2044:      ['Religious Education'],
  religious_education_2046:      ['Religious Education'],
  // The Forms 1–4 ICT syllabus is taught as Computer Studies.
  technology_studies:            ['Computer Studies'],
  design_and_technology_studies: ['Design and Technology'],
  mathematics_ii:                ['Additional Mathematics'],
  travel_tourism:                ['Travel and Tourism'],
}

// Grades 1–3 teach combined subjects, so a separate subject collapses into the
// combined folder. Keyed by slug.
const LOWER_PRIMARY_FALLBACK = {
  mathematics:         'Mathematics and Science',
  integrated_science:  'Mathematics and Science',
  technology_studies:  'Creative and Technology Studies',
  expressive_arts:     'Creative and Technology Studies',
  home_economics:      'Creative and Technology Studies',
  social_studies:      'Literacy and Language',
}
const LOWER_PRIMARY_GRADES = ['Grade 1', 'Grade 2', 'Grade 3']

// The folder list for a grade, keyed by slug. The lists are module constants,
// so one pass per list is enough.
const FOLDERS_BY_SLUG = new WeakMap()
function foldersBySlug(allowed) {
  let map = FOLDERS_BY_SLUG.get(allowed)
  if (!map) {
    map = new Map()
    for (const label of allowed) {
      const slug = subjectSlug(label)
      if (slug && !map.has(slug)) map.set(slug, label)
    }
    FOLDERS_BY_SLUG.set(allowed, map)
  }
  return map
}

const SMALL_WORDS = new Set(['and', 'in', 'of', 'the', 'for'])

// A readable name for a subject no folder list knows: the syllabus wrapper is
// dropped ("Chinese Syllabus (Forms 1-4)" → "Chinese"), '&' is spelt out, and
// an id is title-cased ("my_custom_subject" → "My Custom Subject").
function ownSubjectLabel(raw, slug) {
  if (OWN_LABEL[slug]) return OWN_LABEL[slug]
  const name = cleanSubjectName(raw).replace(/_/g, ' ').replace(/\s*&\s*/g, ' and ').replace(/\s+/g, ' ').trim()
  return name
    .split(' ')
    .map((word, i) => {
      const lower = word.toLowerCase()
      if (/^[ivx]+$/.test(lower) && lower.length > 1) return lower.toUpperCase()
      if (i > 0 && SMALL_WORDS.has(lower)) return lower
      return word.charAt(0).toUpperCase() + word.slice(1)
    })
    .join(' ')
}

/**
 * Resolve the library folder for a subject, given in any of the three shapes
 * above. A value that is already one of the grade's folders is returned
 * unchanged, so re-resolving a filed document is a no-op.
 *
 * Falls back to the subject's own readable name when the grade has no folder
 * for it — the document is never dropped, it shows as a folder of its own.
 */
export function resolveSubject(subject, syllabus, gradeForm) {
  if (!subject) return null
  const raw = String(subject).trim()
  if (!raw) return null

  // Already one of this grade's folders?
  const allowed = getSubjectsForGradeForm(syllabus, gradeForm)
  if (allowed.includes(raw)) return raw

  const slug = subjectSlug(raw)

  // The grade's own folder for this subject.
  const own = foldersBySlug(allowed).get(slug)
  if (own) return own

  // A folder this subject is taught under at this grade.
  for (const alias of FOLDER_ALIASES[slug] || []) {
    if (allowed.includes(alias)) return alias
  }

  // Lower-primary subjects collapse into the combined folders.
  if (LOWER_PRIMARY_GRADES.includes(gradeForm)) {
    const collapsed = LOWER_PRIMARY_FALLBACK[slug]
    if (collapsed && allowed.includes(collapsed)) return collapsed
  }

  return ownSubjectLabel(raw, slug)
}

/* ── Term translation ────────────────────────────────────────── */

export function resolveTerm(term) {
  if (term === null || term === undefined || term === '') return null
  const raw = String(term).trim()
  if (/^\d$/.test(raw)) return `Term ${raw}`
  if (/^Term\s+\d$/i.test(raw)) return raw.replace(/term/i, 'Term').replace(/\s+/g, ' ')
  return raw
}

/* ── Public API: classify a generation / assessment ──────────── */

/**
 * Maps a raw studio payload (grade='G4', subject='mathematics', term=2)
 * to canonical library coords {libraryType, syllabus, gradeForm, term,
 * subject, assessmentType, path}. Returns null if `libraryType` is missing.
 */
export function classifyForLibrary({
  libraryType,
  syllabusHint,
  grade,
  term,
  subject,
  assessmentType,
}) {
  if (!libraryType) return null
  const { syllabus, gradeForm } = resolveGradeForm(grade, syllabusHint)
  const academicSubject = resolveSubject(subject, syllabus, gradeForm)
  const academicTerm = resolveTerm(term)
  return buildLibraryCoords({
    libraryType,
    syllabus,
    gradeForm,
    term: academicTerm,
    subject: academicSubject,
    assessmentType: assessmentType || null,
  })
}

/* ── Read side: where a SAVED document files ─────────────────── */

const TERM_VALUES = TERMS.map((t) => t.value)

function knownTerm(value) {
  const term = resolveTerm(value)
  return TERM_VALUES.includes(term) ? term : null
}

// A Firestore Timestamp, a Date, epoch millis or an ISO string → the calendar
// day in Zambia (UTC+2, no daylight saving), as 'YYYY-MM-DD'.
function zambianDay(value) {
  if (!value) return ''
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value
  const ms = typeof value.toMillis === 'function' ? value.toMillis()
    : typeof value.seconds === 'number' ? value.seconds * 1000
    : new Date(value).getTime()
  if (!Number.isFinite(ms)) return ''
  return new Date(ms + 2 * 60 * 60 * 1000).toISOString().slice(0, 10)
}

// The school term a day belongs to on the national calendar — the upcoming
// term when the day falls in a holiday, which is the term a plan written in
// the holidays is for. Null for a day outside the years the calendar holds,
// where "the next term" would be a guess years away from the document.
export function calendarTermForDay(day) {
  const iso = zambianDay(day)
  if (!iso || !MOE_CALENDAR[Number(iso.slice(0, 4))]) return null
  const context = resolveTeachingContext({ referenceDate: iso })
  return context.status === 'ok' && context.termNumber != null
    ? knownTerm(context.termNumber)
    : null
}

/**
 * The library coords a saved row files under WHEN READ — the stored `library`
 * map with two repairs, neither of which writes anything back:
 *
 *   • subject — re-resolved through resolveSubject, so a document stored under
 *     a raw syllabus key ("Science Syllabus (Grades 4-6)") opens in the real
 *     "Integrated Science" folder. A value that is already a folder is left
 *     exactly as it is.
 *   • term — when none was stored, taken from what the document itself
 *     recorded (inputs.term, meta.planned.termNumber, meta.termWeek). A lesson
 *     plan with none of those files under the term its planned date — or,
 *     failing that, the day it was made — falls in.
 *
 * A document the teacher moved by hand (`movedByTeacher`, written by the Move
 * dialog) keeps the term they gave it, INCLUDING none: Unsorted is a real
 * destination there, and inferring a term would undo their choice.
 *
 * Returns the stored map itself when nothing changes, so callers can compare
 * by identity. Returns null for a row with no `library`.
 */
export function resolveFiledLibrary(row, sectionOverride = null) {
  const lib = row && row.library
  if (!lib || typeof lib !== 'object') return null
  const section = sectionOverride || LIBRARY_SECTION_BY_ID[lib.libraryType] || null

  const syllabus = lib.syllabus === 'CDC' ? SYLLABUS_TYPES.OBC : lib.syllabus
  const subject = lib.subject ? resolveSubject(lib.subject, syllabus, lib.gradeForm) : (lib.subject || null)

  let term = lib.term || null
  if (!term && section?.hasTerm && !lib.movedByTeacher) {
    const meta = row.meta || {}
    const weekMatch = String(meta.termWeek || '').match(/Term\s*(\d)/i)
    term = knownTerm(row.inputs?.term)
      || knownTerm(meta.planned?.termNumber)
      || (weekMatch ? knownTerm(weekMatch[1]) : null)
    if (!term && section.id === LIBRARY_TYPES.LESSON_PLANS) {
      term = calendarTermForDay(meta.planned?.plannedDate) || calendarTermForDay(row.createdAt)
    }
  }

  if (subject === (lib.subject || null) && term === (lib.term || null)) return lib
  return {
    ...lib,
    ...buildLibraryCoords({ ...lib, subject, term }),
    // buildLibraryCoords normalises nothing about the syllabus; keep the
    // stored value so a later write cannot silently rewrite it.
    syllabus: lib.syllabus || null,
  }
}

/* ── Tool → library type lookup ──────────────────────────────── */
//
// Used by the library list view to bucket existing aiGenerations whose
// `library` field hasn't been backfilled yet (legacy rows).

export const TOOL_TO_LIBRARY_TYPE = {
  lesson_plan:       LIBRARY_TYPES.LESSON_PLANS,
  'lesson-plan':     LIBRARY_TYPES.LESSON_PLANS,
  scheme_of_work:    LIBRARY_TYPES.SCHEMES_OF_WORK,
  weekly_forecast:   LIBRARY_TYPES.WEEKLY_FORECASTS,
  record_of_work:    LIBRARY_TYPES.RECORDS_OF_WORK,
  mark_schedule:     LIBRARY_TYPES.MARK_SCHEDULES,
  class_timetable:   LIBRARY_TYPES.CLASS_TIMETABLES,
  notes:             LIBRARY_TYPES.NOTES,
  worksheet:         LIBRARY_TYPES.ASSESSMENTS, // worksheets read as assessments
  rubric:            LIBRARY_TYPES.ASSESSMENTS,
  homework:          LIBRARY_TYPES.ASSESSMENTS, // matches HomeworkStudio's attach
  full_lesson:       LIBRARY_TYPES.LESSON_PLANS, // retired studio; historical lessons file here
  sba_task:          LIBRARY_TYPES.SBA_TASKS,
  sba_mark_sheet:    LIBRARY_TYPES.SBA_MARK_SHEETS,
  sba_plan:          LIBRARY_TYPES.SBA_PLANS,
  flashcards:        LIBRARY_TYPES.NOTES,
}
