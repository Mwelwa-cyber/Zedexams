/**
 * Unit tests for the NEW-curriculum (2023 CBC) SBA config — src/config/sbaCbc.js
 * and the curriculum switch facade src/config/sbaCurriculum.js.
 *
 * Totals are checked against the ECZ "School Based Assessment Guidelines for
 * Examination for Primary School Certificate 2026" Assessment Schedule tables.
 *
 * Run: node scripts/test-sba-cbc.mjs
 */

import assert from 'node:assert'
import { createRequire } from 'node:module'
import {
  SBA_CBC_GRADES,
  SBA_CBC_SUBJECTS,
  SBA_CBC_WEIGHT,
  getSbaCbcTaskTypes,
  getSbaCbcTaskTypesForGrade,
  getSbaCbcBlueprint,
  getSbaCbcMarkOptions,
  getSbaCbcGradeTotal,
  getSbaCbcCombinedTotal,
  weightTaskScore,
  convertSbaCbcMark,
  combineSbaCbcMarks,
} from '../src/config/sbaCbc.js'
import {
  getSbaCurriculum,
  normalizeSbaCurriculum,
  convertSheetMark,
  sheetFormula,
  sheetConversion,
} from '../src/config/sbaCurriculum.js'
import { buildSbaPlan } from '../src/utils/sbaPlanner.js'
import { buildSbaTrackerWorkbookFiles } from '../src/engines/export-engine/sbaTrackerToXlsx.js'

let passed = 0
function eq(name, a, b) {
  assert.deepStrictEqual(a, b, `${name} (got ${JSON.stringify(a)}, expected ${JSON.stringify(b)})`)
  passed += 1
  console.log(`  ok  ${name}`)
}
function ok(name, cond) {
  assert.ok(cond, name)
  passed += 1
  console.log(`  ok  ${name}`)
}

console.log('sbaCbc — scope')
eq('only Grades 4 and 5 (no Grade 6)', SBA_CBC_GRADES.map((g) => g.value), ['G4', 'G5'])
eq('eight subjects, CTS is split up', SBA_CBC_SUBJECTS.map((s) => s.value), [
  'english', 'zambian_language', 'mathematics', 'science', 'social_studies',
  'technology_studies', 'home_economics', 'expressive_arts',
])
eq('SBA weighting is 30%', SBA_CBC_WEIGHT, 30)

console.log('sbaCbc — blueprints match the printed schedules')
// subject → [G4 tasks, G4 marks, G5 tasks, G5 marks, combined]
const EXPECTED = {
  english: [10, 50, 10, 50, 100],
  zambian_language: [5, 40, 9, 60, 100],
  mathematics: [6, 100, 6, 100, 200],
  science: [5, 90, 6, 110, 200],
  social_studies: [5, 100, 5, 100, 200],
  technology_studies: [13, 100, 13, 100, 200],
  home_economics: [6, 100, 6, 100, 200],
  expressive_arts: [6, 100, 6, 100, 200],
}
for (const [subject, [t4, m4, t5, m5, all]] of Object.entries(EXPECTED)) {
  const g4 = getSbaCbcBlueprint(subject, 'G4')
  const g5 = getSbaCbcBlueprint(subject, 'G5')
  eq(`${subject} G4: ${t4} tasks / ${m4} marks`, [g4.columns.length, g4.total], [t4, m4])
  eq(`${subject} G5: ${t5} tasks / ${m5} marks`, [g5.columns.length, g5.total], [t5, m5])
  eq(`${subject} combined total ${all}`, getSbaCbcCombinedTotal(subject), all)
}
eq('no Grade 6 blueprint', getSbaCbcBlueprint('mathematics', 'G6'), null)
eq('maths G4 tasks per term 2/2/2', ['Term 1', 'Term 2', 'Term 3'].map(
  (t) => getSbaCbcBlueprint('mathematics', 'G4').columns.filter((c) => c.group === t).length,
), [2, 2, 2])
eq('science G5 project is in Term 2', getSbaCbcBlueprint('science', 'G5').columns
  .filter((c) => c.type === 'project').map((c) => c.group), ['Term 2'])

console.log('sbaCbc — every blueprint task exists in its subject catalogue')
for (const s of SBA_CBC_SUBJECTS) {
  const known = new Set(getSbaCbcTaskTypes(s.value).map((t) => t.value))
  for (const g of SBA_CBC_GRADES) {
    for (const c of getSbaCbcBlueprint(s.value, g.value).columns) {
      ok(`${s.value} ${g.value} ${c.key} (${c.type}) is catalogued`, known.has(c.type))
    }
  }
  ok(`${s.value} column keys are unique`, new Set(
    SBA_CBC_GRADES.flatMap((g) => getSbaCbcBlueprint(s.value, g.value).columns.map((c) => `${g.value}${c.key}`)),
  ).size === getSbaCbcBlueprint(s.value, 'G4').columns.length + getSbaCbcBlueprint(s.value, 'G5').columns.length)
}

console.log('sbaCbc — mark options per task type')
eq('maths G4 assignment → 20 then 10', getSbaCbcMarkOptions('mathematics', 'G4', 'assignment'), [20, 10])
eq('science G5 class test → 10', getSbaCbcMarkOptions('science', 'G5', 'class_test'), [10])
eq('unknown task → none', getSbaCbcMarkOptions('science', 'G5', 'nope'), [])
eq('Grade total lookup', getSbaCbcGradeTotal('science', 'G4'), 90)

console.log('sbaCbc — mark conversion')
eq('rubric 15/20 on a 10-mark task → 7.5 (guidelines worked example)', weightTaskScore(15, 20, 10), 7.5)
eq('weighted score is capped at the task marks', weightTaskScore(30, 20, 10), 10)
eq('bad rubric total → 0', weightTaskScore(5, 0, 10), 0)
eq('170/200 → 25.5 of 30', convertSbaCbcMark(170, 200), 25.5)
eq('full marks → 30', convertSbaCbcMark(200, 200), 30)
eq('over-max clamps to 30', convertSbaCbcMark(250, 200), 30)
eq('zero divisor → 0', convertSbaCbcMark(10, 0), 0)
eq('English 80/100 → 24', convertSbaCbcMark(80, 100), 24)
eq('combine maths G4 80 + G5 90', combineSbaCbcMarks('mathematics', { g4: 80, g5: 90 }), { raw: 170, max: 200, weighted: 25.5 })
eq('combine English uses its own 100 max', combineSbaCbcMarks('english', { g4: 40, g5: 45 }), { raw: 85, max: 100, weighted: 25.5 })

console.log('sbaCurriculum — switch facade')
eq('normalize cbc/obc', [normalizeSbaCurriculum('cbc'), normalizeSbaCurriculum('obc'), normalizeSbaCurriculum('x')], ['cbc', 'obc', null])
eq('default is the new curriculum', getSbaCurriculum(undefined).value, 'cbc')
eq('cbc grades', getSbaCurriculum('cbc').grades.map((g) => g.value), ['G4', 'G5'])
eq('obc grades unchanged', getSbaCurriculum('obc').grades.map((g) => g.value), ['G5', 'G6', 'G7'])
eq('obc keeps the CTS subject', Boolean(getSbaCurriculum('obc').getSubject('creative_and_technology_studies')), true)
eq('cbc has no CTS subject', getSbaCurriculum('cbc').getSubject('creative_and_technology_studies'), null)
eq('cbc blueprint via facade', getSbaCurriculum('cbc').getBlueprint('english', 'G5').total, 50)
eq('obc blueprint via facade', getSbaCurriculum('obc').getBlueprint('mathematics', 'G5').total, 240)
eq('syllabus frameworks', [getSbaCurriculum('cbc').framework, getSbaCurriculum('obc').framework], ['2023', '2013'])

console.log('sbaCurriculum — per-grade sheet conversion')
eq('obc 120/240 → 5 (/10)', convertSheetMark('obc', 120, 240), 5)
eq('cbc 75/100 → 75%', convertSheetMark('cbc', 75, 100), 75)
eq('cbc clamps to 100%', convertSheetMark('cbc', 120, 100), 100)
eq('obc sheet column', sheetConversion('obc').column, 'SBA /10')
eq('cbc sheet column', sheetConversion('cbc').column, 'Percent')
eq('obc formula is out of 10', sheetFormula('obc', 'T5', 240), 'IFERROR(MIN(10,ROUND(T5/240*10,0)),0)')
eq('cbc formula is a percentage', sheetFormula('cbc', 'T5', 100), 'IFERROR(MIN(100,ROUND(T5/100*100,0)),0)')

console.log('sbaPlanner — works for both curricula')
const cbcPlan = buildSbaPlan('mathematics', 'G4', {}, 'cbc')
eq('cbc plan: 3 term groups, 6 tasks, 100 marks', [cbcPlan.groups.length, cbcPlan.summary.total, cbcPlan.total], [3, 6, 100])
eq('cbc plan rejects Grade 6', buildSbaPlan('mathematics', 'G6', {}, 'cbc'), null)
ok('default curriculum stays old (Grade 6 plan exists)', buildSbaPlan('mathematics', 'G6', {}) !== null)

console.log('sbaTrackerToXlsx — new-curriculum sheet')
{
  const bp = getSbaCbcBlueprint('mathematics', 'G4')
  const sheetXml = (header) => Object.values(buildSbaTrackerWorkbookFiles({
    header, columns: bp.columns, total: bp.total, pupils: [{ name: 'A', marks: { c1: 10 } }],
  })).join('')
  const cbc = sheetXml({ curriculum: 'cbc', subjectLabel: 'Mathematics', gradeLabel: 'Grade 4', year: '2026' })
  ok('cbc sheet has a percent column, no /10', /PERCENT/.test(cbc) && !/SBA \/10/.test(cbc))
  ok('cbc sheet formula is out of 100', /\/100\*100/.test(cbc))
  const legacy = sheetXml({ subjectLabel: 'Mathematics', gradeLabel: 'Grade 5', year: '2024' })
  ok('a sheet with no curriculum is still the old /10 sheet', /SBA \/10/.test(legacy) && /\*10,0/.test(legacy))
}

{
  // ── Review fixes: grade schedules, rounding, client/server parity ─────
  const g4Maths = getSbaCbcTaskTypesForGrade('mathematics', 'G4').map((t) => t.value)
  ok('Grade 4 Maths offers no project (its schedule has none)', !g4Maths.includes('project'))
  ok('Grade 5 Maths keeps the project', getSbaCbcTaskTypesForGrade('mathematics', 'G5').some((t) => t.value === 'project'))
  ok('facade filters by grade when given one', getSbaCurriculum('cbc').getTaskTypes('mathematics', 'G4').every((t) => g4Maths.includes(t.value)))
  ok('facade without a grade still lists the subject\'s types', getSbaCurriculum('cbc').getTaskTypes('mathematics').length > g4Maths.length)
  ok('every type a grade offers has marks in that grade\'s blueprint',
    SBA_CBC_GRADES.every((g) => SBA_CBC_SUBJECTS.every((s) =>
      getSbaCbcTaskTypesForGrade(s.value, g.value).every((t) => getSbaCbcMarkOptions(s.value, g.value, t.value).length > 0))))

  // 23/40 is exactly 57.5 -> 58 (the naive o/t*100 gives 57.4999…)
  ok('percent rounds half up: 23/40 -> 58', convertSheetMark('cbc', 23, 40) === 58)
  ok('percent neighbours unchanged: 22/40 -> 55, 24/40 -> 60', convertSheetMark('cbc', 22, 40) === 55 && convertSheetMark('cbc', 24, 40) === 60)
  ok('percent stays bounded', convertSheetMark('cbc', 50, 40) === 100 && convertSheetMark('cbc', -1, 40) === 0 && convertSheetMark('cbc', 5, 0) === 0)

  // The server keeps its own copy of the per-grade schedule (functions/ cannot
  // import src/). It must agree with the client blueprints, exactly.
  const { CBC_GRADE_SCHEDULE } = createRequire(import.meta.url)('../functions/teacherTools/sbaTaxonomy.js')
  for (const g of SBA_CBC_GRADES) {
    for (const s of SBA_CBC_SUBJECTS) {
      const bp = getSbaCbcBlueprint(s.value, g.value)
      const fromClient = {}
      for (const c of bp.columns) (fromClient[c.type] ||= []).includes(c.max) || fromClient[c.type].push(c.max)
      assert.deepStrictEqual(CBC_GRADE_SCHEDULE[g.value][s.value], fromClient, `${g.value} ${s.value} server schedule drifted from the client blueprint`)
    }
  }
  ok('server per-grade schedule matches the client blueprints (all grades, all subjects)', true)
}

console.log(`\n${passed} assertions passed`)
