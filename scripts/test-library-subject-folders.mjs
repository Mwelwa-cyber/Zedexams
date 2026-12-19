#!/usr/bin/env node
/**
 * Every subject a studio offers must file into a folder the library shows.
 *
 * THE BUG THIS HOLDS: the Lesson Plan Studio handed the library the raw
 * syllabus key as the subject ("Science Syllabus (Grades 4-6)", "Lower Primary
 * Syllabi (Grades 1-3)::Grade 1 - English Language"). Nothing translated it, so
 * it was stored as it came, and the library drew it as a grey folder of its own
 * beside the real — empty — "Integrated Science" folder. A teacher saw "my
 * lesson plan made its own folder". It was true of EVERY subject the studio
 * offers, at every grade, in both curricula (212 of 212 before the fix), and
 * of 86 of the same 212 choices through the other studios' subject ids, where
 * a grade had no folder list or a subject had no folder.
 *
 * So this walks the same syllabus data the studios read and, for each grade
 * and each subject offered there, asserts three things:
 *
 *   1. the raw key (Lesson Plan Studio) files into one of the grade's folders
 *   2. the subject id (every other studio) files into one of them too — and
 *      the SAME one
 *   3. whatever the OLD code stored for either — which is what saved documents
 *      still hold — re-resolves into one of the grade's folders, so documents
 *      saved before the fix open in the right place without being rewritten
 *
 * A new syllabus document, a renamed sheet or a trimmed folder list that leaves
 * a subject with nowhere to land fails here, naming the grade and the subject.
 *
 * Run: npm run test:library-subject-folders
 */
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  classifyForLibrary,
  resolveFiledLibrary,
  resolveGradeForm,
  resolveSubject,
} from '../src/utils/libraryClassification.js'
import { LIBRARY_TYPES, getSubjectsForGradeForm, getCoreSubjectsForGradeForm } from '../src/config/library.js'
import { CBC_GRADES, PREVIOUS_GRADES } from '../src/features/lessonPlanStudio/lib/studioGrades.js'
import { subjectSlugOf } from '../src/shared/utils/curriculumSelectorConstants.js'
import { mathsScienceLabelForGrade } from '../src/config/mathsScienceArea.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')

let pass = 0
let fail = 0
const failures = []
function test(name, fn) {
  try { fn(); pass++; console.log(`  ok  ${name}`) }
  catch (err) { fail++; failures.push({ name, message: err.message }); console.log(`  FAIL ${name}\n       ${err.message}`) }
}
function assert(c, m) { if (!c) throw new Error(m || 'assertion failed') }
function eq(a, b, m) { assert(a === b, `${m || 'not equal'} — got ${JSON.stringify(a)}, expected ${JSON.stringify(b)}`) }

/* ── The subject keys the studios offer, per grade ───────────────
 * A deliberately small mirror of getSubjectsForGrade in
 * src/shared/utils/curriculumDataService.js (which fetches over HTTP and so
 * cannot run here): a syllabus document is offered for a grade when one of its
 * sheets matches the grade; several matching sheets become one strand key each.
 */
const ECE_SHEET = { nursery: '3-4 years', reception: '4-5 years' }
function sheetMatchesGrade(sheet, grade) {
  const s = sheet.trim().toLowerCase()
  const r = grade.trim().toLowerCase()
  const g = ECE_SHEET[r] ?? r
  return s === g || s.startsWith(`${g} `) || g.startsWith(`${s} `)
}
const SPLIT_DOCUMENTS = {
  'Commerce & Principles of Accounts Syllabus (Forms 1-4)': ['Commerce', 'Principles of Accounts'],
}
function subjectKeysFor(data, grade) {
  const keys = []
  for (const [document, sheets] of Object.entries(data)) {
    const matching = Object.keys(sheets).filter((sheet) => sheetMatchesGrade(sheet, grade))
    if (!matching.length) continue
    if (SPLIT_DOCUMENTS[document]) for (const part of SPLIT_DOCUMENTS[document]) keys.push(`${document}::${part}`)
    else if (matching.length === 1) keys.push(document)
    else for (const sheet of matching) keys.push(`${document}::${sheet}`)
  }
  return keys
}

/* ── What the code BEFORE the fix stored ─────────────────────────
 * Kept verbatim (map and all) because it is the only record of what saved
 * documents hold in `library.subject`. It is not used to file anything.
 */
const OLD_LABEL_MAP = {
  english: 'English Language', literacy: 'Literacy and Language', cinyanja: 'Zambian Language',
  zambian_language: 'Zambian Language', mathematics: 'Mathematics', numeracy: 'Mathematics and Science',
  integrated_science: 'Integrated Science', environmental_science: 'Integrated Science',
  biology: 'Integrated Science', chemistry: 'Chemistry', physics: 'Physics',
  social_studies: 'Social Studies', history: 'History', geography: 'Geography',
  civic_education: 'Social Studies', religious_education: 'Religious Education',
  religious_education_2044: 'Religious Education', religious_education_2046: 'Religious Education',
  technology_studies: 'Technology Studies', creative_and_technology_studies: 'Creative and Technology Studies',
  home_economics: 'Home Economics', expressive_arts: 'Expressive Arts', physical_education: 'Expressive Arts',
}
const OLD_LOWER_PRIMARY = {
  Mathematics: 'Mathematics and Science', 'Integrated Science': 'Mathematics and Science',
  'Technology Studies': 'Creative and Technology Studies', 'Expressive Arts': 'Creative and Technology Studies',
  'Home Economics': 'Creative and Technology Studies', 'Social Studies': 'Literacy and Language',
}
const OLD_CBC_LOWER = ['English Language', 'Mathematics and Science', 'Creative and Technology Studies', 'Literacy and Language', 'Zambian Language']
const OLD_CBC_UPPER = ['Mathematics', 'English Language', 'Integrated Science', 'Social Studies', 'Technology Studies', 'Home Economics', 'Expressive Arts', 'Zambian Language']
const OLD_CBC_JUNIOR = ['English Language', 'Mathematics', 'Integrated Science', 'Social Studies', 'Civic Education', 'Geography', 'History', 'Religious Education', 'Business Studies', 'Computer Studies', 'Home Economics', 'Design and Technology', 'Expressive Arts', 'Agricultural Science', 'Zambian Language']
const OLD_CBC_SENIOR = ['English Language', 'Mathematics', 'Additional Mathematics', 'Biology', 'Chemistry', 'Physics', 'Science', 'Geography', 'History', 'Civic Education', 'Religious Education', 'Commerce', 'Principles of Accounts', 'Business Studies', 'Computer Studies', 'Agricultural Science', 'Food and Nutrition', 'Home Management', 'Art and Design', 'Physical Education']
const OLD_OBC_SENIOR = ['Mathematics', 'English Language', 'Biology', 'Chemistry', 'Physics', 'Integrated Science', 'History', 'Geography', 'Civic Education', 'Religious Education', 'Physical Education', 'Agricultural Science', 'Art and Design', 'Food and Nutrition', 'Home Management', 'Technology Studies']
function oldFolders(syllabus, gradeForm) {
  if (syllabus === 'CBC') {
    if (['Grade 1', 'Grade 2', 'Grade 3'].includes(gradeForm)) return OLD_CBC_LOWER
    if (['Grade 4', 'Grade 5', 'Grade 6'].includes(gradeForm)) return OLD_CBC_UPPER
    if (['Form 1', 'Form 2'].includes(gradeForm)) return OLD_CBC_JUNIOR
    if (['Form 3', 'Form 4'].includes(gradeForm)) return OLD_CBC_SENIOR
    return []
  }
  if (gradeForm === 'Grade 3') return OLD_CBC_LOWER
  if (['Grade 5', 'Grade 6', 'Grade 7'].includes(gradeForm)) return OLD_CBC_UPPER
  if (['Grade 10', 'Grade 11', 'Grade 12'].includes(gradeForm)) return OLD_OBC_SENIOR
  return []
}
function oldResolveSubject(subject, syllabus, gradeForm) {
  const raw = String(subject).trim()
  const allowed = oldFolders(syllabus, gradeForm)
  if (allowed.includes(raw)) return raw
  const mapped = OLD_LABEL_MAP[raw.toLowerCase()] || raw.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
  if (allowed.includes(mapped)) return mapped
  if (['Grade 1', 'Grade 2', 'Grade 3'].includes(gradeForm)) {
    const collapsed = OLD_LOWER_PRIMARY[mapped]
    if (collapsed && allowed.includes(collapsed)) return collapsed
  }
  return mapped
}

/* ── The walk ────────────────────────────────────────────────── */

const CURRICULA = [
  { hint: 'CBC', file: 'curriculum-data.json', grades: CBC_GRADES },
  { hint: 'OBC', file: 'curriculum-data-2013.json', grades: PREVIOUS_GRADES },
]

let choices = 0
const homeless = { rawKey: [], subjectId: [], disagree: [], savedRawKey: [], savedSubjectId: [] }

for (const { hint, file, grades } of CURRICULA) {
  const data = JSON.parse(readFileSync(join(ROOT, 'public', 'syllabi', file), 'utf8'))
  for (const { value: grade } of grades) {
    const { syllabus, gradeForm } = resolveGradeForm(grade, hint)
    const folders = getSubjectsForGradeForm(syllabus, gradeForm)
    const where = `${syllabus} ${gradeForm}`
    for (const key of subjectKeysFor(data, grade)) {
      choices++
      const fromKey = resolveSubject(key, syllabus, gradeForm)
      const fromId = resolveSubject(subjectSlugOf(key), syllabus, gradeForm)
      if (!folders.includes(fromKey)) homeless.rawKey.push(`${where}: "${key}" → "${fromKey}"`)
      if (!folders.includes(fromId)) homeless.subjectId.push(`${where}: "${subjectSlugOf(key)}" → "${fromId}"`)
      if (fromKey !== fromId) homeless.disagree.push(`${where}: "${key}" → "${fromKey}" but its id → "${fromId}"`)

      const savedKey = oldResolveSubject(key, syllabus, gradeForm)
      const refiledKey = resolveSubject(savedKey, syllabus, gradeForm)
      if (!folders.includes(refiledKey)) homeless.savedRawKey.push(`${where}: saved "${savedKey}" → "${refiledKey}"`)

      const savedId = oldResolveSubject(subjectSlugOf(key), syllabus, gradeForm)
      const refiledId = resolveSubject(savedId, syllabus, gradeForm)
      if (!folders.includes(refiledId)) homeless.savedSubjectId.push(`${where}: saved "${savedId}" → "${refiledId}"`)
    }
  }
}

const list = (rows) => `\n         ${rows.slice(0, 12).join('\n         ')}${rows.length > 12 ? `\n         … and ${rows.length - 12} more` : ''}`

console.log('\nevery subject the studios offer has a library folder')
test('the walk actually covered the syllabus data', () => {
  assert(choices >= 200, `only ${choices} grade/subject choices were walked — the syllabus files or the grade lists moved`)
})
test('a raw syllabus key (Lesson Plan Studio) files into one of the grade’s folders', () => {
  assert(!homeless.rawKey.length, `${homeless.rawKey.length} of ${choices} have no folder:${list(homeless.rawKey)}`)
})
test('a subject id (the other studios) files into one of the grade’s folders', () => {
  assert(!homeless.subjectId.length, `${homeless.subjectId.length} of ${choices} have no folder:${list(homeless.subjectId)}`)
})
test('both shapes of the same subject file into the same folder', () => {
  assert(!homeless.disagree.length, `${homeless.disagree.length} disagree:${list(homeless.disagree)}`)
})

console.log('\ndocuments saved before the fix open in the right folder')
test('a subject stored as a raw syllabus key re-resolves into one of the grade’s folders', () => {
  assert(!homeless.savedRawKey.length, `${homeless.savedRawKey.length} of ${choices} stay stranded:${list(homeless.savedRawKey)}`)
})
test('a subject stored from a subject id re-resolves into one of the grade’s folders', () => {
  assert(!homeless.savedSubjectId.length, `${homeless.savedSubjectId.length} of ${choices} stay stranded:${list(homeless.savedSubjectId)}`)
})

console.log('\nthe cases teachers reported')
test('a Grade 4 Science plan files under Integrated Science, not "Science Syllabus…"', () => {
  const coords = classifyForLibrary({
    libraryType: LIBRARY_TYPES.LESSON_PLANS, syllabusHint: 'CBC',
    grade: 'Grade 4', subject: 'Science Syllabus (Grades 4-6)', term: '1',
  })
  eq(coords.subject, 'Integrated Science')
  eq(coords.path, 'Lesson Plans/CBC/Grade 4/Term 1/Integrated Science')
})
test('the plan already saved under "Science Syllabus…" is read into Integrated Science', () => {
  const stored = {
    libraryType: LIBRARY_TYPES.LESSON_PLANS, syllabus: 'CBC', gradeForm: 'Grade 4', term: 'Term 1',
    subject: 'Science Syllabus (Grades 4-6)', assessmentType: null,
    path: 'Lesson Plans/CBC/Grade 4/Term 1/Science Syllabus (Grades 4-6)',
  }
  const row = { id: 'p1', tool: 'lesson_plan', library: stored }
  const filed = resolveFiledLibrary(row)
  eq(filed.subject, 'Integrated Science')
  eq(filed.path, 'Lesson Plans/CBC/Grade 4/Term 1/Integrated Science')
  eq(stored.subject, 'Science Syllabus (Grades 4-6)', 'the stored map must not be mutated')
})
test('Nursery and Reception have folders, and the maths area takes its early-childhood name', () => {
  for (const grade of ['Nursery', 'Reception']) {
    const folders = getSubjectsForGradeForm('CBC', grade)
    eq(folders.length, 4, `${grade} folder count`)
    assert(folders.includes(mathsScienceLabelForGrade(grade)), `${grade} lacks "${mathsScienceLabelForGrade(grade)}"`)
  }
  eq(
    resolveSubject('Early Childhood Education Syllabi (3-5 Years)::4-5 Years - Pre-Maths & Science', 'CBC', 'Reception'),
    'Pre-Mathematics and Science',
  )
})
test('a subject with a folder of its own is no longer folded into another subject’s', () => {
  eq(resolveSubject('biology', 'CBC', 'Form 3'), 'Biology')
  eq(resolveSubject('civic_education', 'OBC', 'Grade 10'), 'Civic Education')
  eq(resolveSubject('physical_education', 'CBC', 'Form 4'), 'Physical Education')
  // …and still folds where the grade has no folder of its own for it.
  eq(resolveSubject('environmental_science', 'CBC', 'Grade 4'), 'Integrated Science')
})
test('a folder name is returned unchanged, so re-reading a filed document moves nothing', () => {
  for (const [syllabus, gradeForm] of [['CBC', 'Nursery'], ['CBC', 'Grade 2'], ['CBC', 'Grade 5'], ['CBC', 'Form 1'], ['CBC', 'Form 4'], ['OBC', 'Grade 3'], ['OBC', 'Grade 4'], ['OBC', 'Grade 7'], ['OBC', 'Grade 9'], ['OBC', 'Grade 12']]) {
    for (const folder of getSubjectsForGradeForm(syllabus, gradeForm)) {
      eq(resolveSubject(folder, syllabus, gradeForm), folder, `${syllabus} ${gradeForm}`)
    }
  }
})
test('a subject no folder list knows keeps a readable name of its own', () => {
  eq(resolveSubject('my_custom_subject', 'CBC', 'Grade 4'), 'My Custom Subject')
  eq(resolveSubject('Chinese Syllabus (Forms 1-4)', 'CBC', 'Form 1'), 'Chinese')
})

console.log('\na missing term is read from the document, never written')
const plan = (library, rest = {}) => ({ id: 'p', tool: 'lesson_plan', library: { libraryType: LIBRARY_TYPES.LESSON_PLANS, syllabus: 'CBC', gradeForm: 'Reception', subject: 'English Language', term: null, ...library }, ...rest })
test('the term the plan itself recorded wins', () => {
  eq(resolveFiledLibrary(plan({}, { inputs: { term: '2' } })).term, 'Term 2')
  eq(resolveFiledLibrary(plan({}, { meta: { planned: { termNumber: 3 } } })).term, 'Term 3')
  eq(resolveFiledLibrary(plan({}, { meta: { termWeek: 'Term 1, Week 4' } })).term, 'Term 1')
})
test('a plan with no term files under the term it was made in', () => {
  // 2026-06-03 is inside Term 2 (11 May – 7 Aug 2026).
  eq(resolveFiledLibrary(plan({}, { createdAt: { seconds: Date.UTC(2026, 5, 3, 9) / 1000 } })).term, 'Term 2')
  // 2026-12-18 is in the holiday after Term 3: the plan is for the next term.
  eq(resolveFiledLibrary(plan({}, { createdAt: new Date(Date.UTC(2026, 11, 18, 14)) })).term, 'Term 1')
  // The planned date outranks the day it was made.
  eq(resolveFiledLibrary(plan({}, { meta: { planned: { plannedDate: '2026-09-21' } }, createdAt: { seconds: Date.UTC(2026, 5, 3) / 1000 } })).term, 'Term 3')
})
test('a date the calendar does not cover is not guessed at', () => {
  eq(resolveFiledLibrary(plan({}, { createdAt: { seconds: Date.UTC(2024, 5, 3) / 1000 } })).term, null)
  eq(resolveFiledLibrary(plan({})).term, null)
})
test('only lesson plans take a term from the calendar', () => {
  const scheme = { id: 's', tool: 'scheme_of_work', createdAt: { seconds: Date.UTC(2026, 5, 3) / 1000 }, library: { libraryType: LIBRARY_TYPES.SCHEMES_OF_WORK, syllabus: 'CBC', gradeForm: 'Grade 4', subject: 'Mathematics', term: null } }
  eq(resolveFiledLibrary(scheme).term, null)
  eq(resolveFiledLibrary({ ...scheme, inputs: { term: 'Term 3' } }).term, 'Term 3')
})
test('a stored term is never overridden', () => {
  eq(resolveFiledLibrary(plan({ term: 'Term 3' }, { inputs: { term: '1' }, createdAt: { seconds: Date.UTC(2026, 5, 3) / 1000 } })).term, 'Term 3')
})
test('a plan the teacher moved to Unsorted stays there', () => {
  const moved = plan({ movedByTeacher: true }, { inputs: { term: '2' }, createdAt: { seconds: Date.UTC(2026, 5, 3) / 1000 } })
  eq(resolveFiledLibrary(moved).term, null)
})
test('a correctly filed document comes back as the very same object', () => {
  const row = plan({ term: 'Term 1' })
  assert(resolveFiledLibrary(row) === row.library, 'an unchanged row must not be copied')
})

test('the class timetable keeps its short core list, not the folder list', () => {
  // The extra folders are for filing only. A timetable that started from the
  // folder list would open with 28 subjects for a Form 1 class.
  const core = getCoreSubjectsForGradeForm('CBC', 'Form 1')
  eq(core.length, 15)
  assert(getSubjectsForGradeForm('CBC', 'Form 1').length > core.length, 'the folder list is the longer one')
  assert(!core.includes('Biology'), 'Biology is a folder, not a core timetable subject, at Form 1')
  assert(core.every((s) => getSubjectsForGradeForm('CBC', 'Form 1').includes(s)), 'every core subject still has a folder')
  eq(getCoreSubjectsForGradeForm('OBC', 'Grade 8').length, 0)
  eq(getCoreSubjectsForGradeForm('CBC', 'Grade 5'), getSubjectsForGradeForm('CBC', 'Grade 5'))
})

console.log('')
console.log(`─── ${pass + fail} tests · ${pass} passed · ${fail} failed ───`)
if (fail > 0) { console.log('\nfailures:'); failures.forEach((f) => console.log(`  × ${f.name}\n    ${f.message}`)); process.exit(1) }
