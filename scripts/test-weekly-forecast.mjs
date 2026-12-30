#!/usr/bin/env node
/* global console, process */
/**
 * Unit tests for the Weekly Forecast studio's scheme→forecast mapper
 * (src/shared/utils/weeklyForecast.js): both saved-scheme shapes (the app
 * generator's schema and the new official 9-column shape), day
 * splitting, and clamping.
 *
 * Plain `node` script that throws on failure, per repo convention.
 * Run: npm run test:weekly-forecast   (also via npm run test:all)
 */
import {
  schemeWeeks,
  weekNumberOf,
  isOfficialSchemeWeek,
  isOfficialScheme,
  normalizeSchemeWeek,
  buildForecastDays,
  weekdaysForPeriods,
} from '../src/shared/utils/weeklyForecast.js'

let pass = 0
let fail = 0
const failures = []

function test(name, fn) {
  try {
    fn()
    pass += 1
    console.log(`  ok  ${name}`)
  } catch (err) {
    fail += 1
    failures.push({ name, message: err.message })
    console.log(`  FAIL ${name}`)
    console.log(`       ${err.message}`)
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg)
}

// The app generator's saved shape (what real teachers have in their libraries).
const OLD_WEEK = {
  weekNumber: 3,
  topic: 'Phonics & Word Study',
  subtopics: ['Letter sounds', 'Two-letter blends'],
  specificOutcomes: ['Sound out all single letters correctly', 'Blend two-letter clusters'],
  keyCompetencies: ['Communication'],
  values: ['Confidence'],
  teachingLearningActivities: ['Flashcard drill', 'Sound walk', 'Blending race'],
  materials: ['Letter flashcards', 'Chalkboard'],
  assessment: 'Oral check: each learner sounds out five letters.',
  references: "Pupil's Book pp. 2-5",
}

// The new official 9-column shape (the /teachers sample + future generator).
const NEW_WEEK = {
  week: '1',
  topic: '4.1 THE HUMAN BODY',
  subtopic: '4.1.1 The Respiratory System',
  specificCompetences: ['4.1.1.1 Demonstrate understanding of the respiratory system'],
  learningActivities: ['Describing the respiratory system', 'Drawing the respiratory system'],
  expectedStandard: 'Understanding of the respiratory system demonstrated satisfactorily',
  methods: ['Exposition', 'Q & A'],
  tlAids: ['Charts', 'Models', 'Science Module'],
  references: 'Grade 4 Science Syllabus p.1',
}

console.log('\nshape detection + normalisation')
test('old app-schema week flattens to forecast fields', () => {
  const n = normalizeSchemeWeek(OLD_WEEK)
  assert(n.weekNumber === 3, 'weekNumber from weekNumber field')
  assert(n.subtopic === 'Letter sounds, Two-letter blends', `subtopics joined (got: ${n.subtopic})`)
  assert(n.specificCompetence.includes('Sound out') && n.specificCompetence.includes('; '), 'outcomes joined with semicolons')
  assert(n.learningActivities.length === 3, 'activities carried over')
  assert(n.expectedStandard.startsWith('Oral check'), 'old schema uses the assessment sentence as the expected standard')
  assert(n.resources.join() === 'Letter flashcards,Chalkboard', 'materials become resources')
})
test('new 9-column week maps field-for-field', () => {
  const n = normalizeSchemeWeek(NEW_WEEK)
  assert(n.weekNumber === 1, 'weekNumber from week field')
  assert(n.subtopic === '4.1.1 The Respiratory System', 'subtopic verbatim')
  assert(n.specificCompetence === '4.1.1.1 Demonstrate understanding of the respiratory system', 'single competence not double-joined')
  assert(n.expectedStandard.includes('satisfactorily'), 'expectedStandard verbatim')
  assert(n.resources.length === 3 && n.resources[0] === 'Charts', 'tlAids become resources')
})
test('normalizeSchemeWeek tolerates junk', () => {
  assert(normalizeSchemeWeek(null) === null, 'null in, null out')
  const n = normalizeSchemeWeek({ topic: 'X' })
  assert(n.topic === 'X' && n.learningActivities.length === 0 && n.weekNumber === null, 'missing fields default empty')
})

console.log('\nweek listing')
test('schemeWeeks + weekNumberOf read either shape', () => {
  assert(schemeWeeks({ weeks: [OLD_WEEK, NEW_WEEK] }).length === 2, 'weeks array surfaced')
  assert(schemeWeeks({}).length === 0 && schemeWeeks(null).length === 0, 'no weeks → empty array')
  assert(weekNumberOf(OLD_WEEK) === 3 && weekNumberOf(NEW_WEEK) === 1, 'week numbers from both shapes')
})

console.log('\nofficial-format detection (shared by SchemeOfWorkView + DOCX export)')
test('isOfficialSchemeWeek tells the two week shapes apart', () => {
  assert(isOfficialSchemeWeek(NEW_WEEK) === true, '9-column week detected')
  assert(isOfficialSchemeWeek(OLD_WEEK) === false, 'app-schema week is not official-shape')
  assert(isOfficialSchemeWeek(null) === false, 'null is not official-shape')
})
test('isOfficialScheme reads schemaVersion fast-paths and falls back to sniffing', () => {
  assert(isOfficialScheme({ schemaVersion: '2.0', weeks: [] }) === true, 'v2 generator output')
  assert(isOfficialScheme({ schemaVersion: 'sow-table-1.0', weeks: [NEW_WEEK] }) === true, 'marketing sample version')
  assert(isOfficialScheme({ schemaVersion: '1.0', weeks: [OLD_WEEK] }) === false, 'v1 generator output stays legacy')
  assert(isOfficialScheme({ weeks: [NEW_WEEK] }) === true, 'unversioned new-shape sniffed from first week')
  assert(isOfficialScheme({ weeks: [OLD_WEEK] }) === false, 'unversioned old-shape sniffed from first week')
  assert(isOfficialScheme(null) === false && isOfficialScheme({}) === false, 'junk is not official')
})

console.log('\nday splitting')
test('buildForecastDays shares the week over the days in order', () => {
  const days = buildForecastDays(OLD_WEEK, 3)
  assert(days.length === 3, 'three teaching days')
  assert(days.every((d) => d.topic === OLD_WEEK.topic), 'the topic runs all week')
  assert(days.every((d) => d.remarks === ''), 'remarks start blank for the teacher')
  assert(days.map((d) => d.day).join(',') === '1,2,3', 'days numbered 1..n')
  assert(days.map((d) => d.learningActivities.join('+')).join('|') === 'Flashcard drill|Sound walk|Blending race', 'one activity a day')
  assert(days.map((d) => d.subtopic).join('|') === 'Letter sounds|Letter sounds|Two-letter blends', 'fewer sub-topics than days: one covers neighbouring days')
  assert(days.every((d) => d.resources.length === 2 && d.expectedStandard), 'resources and standard on every day')
})
test('more items than days are grouped, and none is lost', () => {
  const week = { ...NEW_WEEK, subtopic: 'A; B\nC', learningActivities: ['1', '2', '3', '4', '5'], specificCompetences: ['x', 'y', 'z'] }
  const days = buildForecastDays(week, 2)
  assert(days.map((d) => d.learningActivities.join('')).join('|') === '12|345', 'activities in order')
  assert(days.map((d) => d.subtopic).join('|') === 'A|B; C', 'sub-topics in order')
  assert(days.map((d) => d.specificCompetence).join('|') === 'x|y; z', 'competences in order')
})
test('an activity that runs over two days says it goes on', () => {
  const week = { ...NEW_WEEK, learningActivities: ['1', '2', '3', '4'] }
  const days = buildForecastDays(week, 5)
  assert(days.map((d) => d.learningActivities.join('+')).join('|') === '1|Continue: 1|2|3|4', 'no day repeats another word for word')
})
test('sameEveryDay puts the whole week on every day', () => {
  const days = buildForecastDays(OLD_WEEK, 2, { sameEveryDay: true })
  assert(days.every((d) => d.learningActivities.length === 3 && d.subtopic === 'Letter sounds, Two-letter blends'), 'full content per day')
  days[0].learningActivities.push('Extra revision drill')
  assert(days[1].learningActivities.length === 3, 'editing day 1 does not leak into day 2')
})
test('sub-topics written one after another by syllabus code are told apart', () => {
  const sub = (subtopic) => buildForecastDays({ ...NEW_WEEK, subtopic }, 2).map((d) => d.subtopic).join('|')
  assert(sub('5.1.1 Leaves 5.1.2 Roots') === '5.1.1 Leaves|5.1.2 Roots', sub('5.1.1 Leaves 5.1.2 Roots'))
  assert(sub('Pour 2.5 litres of water') === 'Pour 2.5 litres of water|Pour 2.5 litres of water', 'a plain number is not a code')
})
test('a week with nothing listed gives empty days, not undefined', () => {
  const [d] = buildForecastDays({ topic: 'X' }, 1)
  assert(d.subtopic === '' && d.specificCompetence === '' && d.learningActivities.length === 0, 'blank fields')
})
test('day count clamps to 1..5', () => {
  assert(buildForecastDays(NEW_WEEK, 0).length === 1, 'minimum one day')
  assert(buildForecastDays(NEW_WEEK, 9).length === 5, 'maximum five days')
  assert(buildForecastDays(NEW_WEEK, 'x').length === 3, 'garbage defaults to 3')
})

test('weekdaysForPeriods spreads days from periods per week', () => {
  assert(weekdaysForPeriods(6).join(',') === 'Monday,Tuesday,Wednesday,Thursday,Friday', '6 periods → Mon–Fri')
  assert(weekdaysForPeriods(5).length === 5, '5 periods → 5 days')
  assert(weekdaysForPeriods(4).join(',') === 'Monday,Tuesday,Thursday,Friday', '4 periods → 4 days')
  assert(weekdaysForPeriods(3).join(',') === 'Monday,Wednesday,Friday', '3 periods → Mon/Wed/Fri')
  assert(weekdaysForPeriods(2).join(',') === 'Tuesday,Thursday', '2 periods → Tue/Thu')
  assert(weekdaysForPeriods(1).join(',') === 'Wednesday', '1 period → one day')
  assert(weekdaysForPeriods(0).length === 0 && weekdaysForPeriods('x').length === 0, 'unknown → none')
})

console.log('')
console.log(`─── ${pass + fail} tests · ${pass} passed · ${fail} failed ───`)
if (fail > 0) {
  failures.forEach((f) => console.log(`  × ${f.name}\n    ${f.message}`))
  process.exit(1)
}
