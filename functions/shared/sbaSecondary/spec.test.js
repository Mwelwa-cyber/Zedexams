/**
 * The secondary-SBA specification, checked against the ECZ scheme it encodes.
 *
 * Every number asserted here was read off the 2026 ECSEOL Assessment Schemes
 * (language subjects) — the test is the record of that reading, so a later edit
 * to the data has to contradict the document in a diff someone can see.
 *
 * Also the neutrality guard for this package (same contract as
 * functions/shared/paperQuiz): no React, DOM, Firebase, docx, `require` or
 * `src/` import, because the browser and a Cloud Function both load it.
 *
 * Run: node functions/shared/sbaSecondary/spec.test.js   (test:sba-secondary-spec)
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  SEC_SUBJECTS, SEC_FORMS, SEC_TASK_TYPES, SEC_BLOOM_LEVELS, SEC_MARKING,
  getSecondarySubject, secondaryTaskTypesFor, resolveSecondaryTaskType,
  buildSecondaryBlueprint, checkMarkBudget, eocCoverage, evenMarkSplit,
  secondaryYearsTotal, secondaryWeightingLabel, secondaryLanguageFor,
  secondaryCodeFor, resolveSecondaryRequest,
} from './spec.js'

let passed = 0
function test(name, fn) {
  try { fn(); passed += 1 } catch (err) {
    console.error(`  ✗ ${name}\n    ${err.message}`)
    process.exitCode = 1
  }
}

/* ── The scheme's own figures ────────────────────────────────────────── */

const SCHEME = {
  // subject: [F2 tasks, F2 marks, F3 tasks, F3 marks, project marks, sba%, exam%]
  english: [6, 100, 6, 100, 0, 30, 70],
  literature_english: [8, 100, 7, 100, 0, 30, 70],
  french: [5, 90, 5, 90, 20, 40, 60],
  chinese: [5, 90, 5, 90, 20, 40, 60],
  zambian_languages: [6, 100, 9, 100, 0, 30, 70],
  literature_zambian_languages: [6, 100, 6, 100, 0, 40, 60],
}

test('the six language subjects are all present, and only those', () => {
  assert.deepEqual(SEC_SUBJECTS.map((s) => s.value).sort(), Object.keys(SCHEME).sort())
})

for (const [value, [t2, m2, t3, m3, proj, sba, exam]] of Object.entries(SCHEME)) {
  test(`${value}: tasks, marks and weighting match the scheme`, () => {
    const s = getSecondarySubject(value)
    assert.equal(s.forms.F2.tasks, t2)
    assert.equal(s.forms.F2.marks, m2)
    assert.equal(s.forms.F3.tasks, t3)
    assert.equal(s.forms.F3.marks, m3)
    assert.equal(s.project ? s.project.marks : 0, proj)
    assert.equal(s.sbaWeight, sba)
    assert.equal(s.examWeight, exam)
    assert.equal(secondaryWeightingLabel(value), `${sba}:${exam}`)
  })
}

test('French and Chinese: 90 + 90 + a 20-mark project = 200 SBA marks', () => {
  assert.equal(secondaryYearsTotal('french'), 200)
  assert.equal(secondaryYearsTotal('chinese'), 200)
  assert.equal(secondaryYearsTotal('english'), 200)
})

test('every subject has exactly four Elements of Construct', () => {
  for (const s of SEC_SUBJECTS) {
    assert.equal(s.eocs.length, 4, s.value)
    assert.deepEqual(s.eocs.map((e) => e.id), ['EoC1', 'EoC2', 'EoC3', 'EoC4'], s.value)
  }
})

test('Literature in English: 3/3/2 tasks in Form 2 and 3/3/1 in Form 3', () => {
  const s = getSecondarySubject('literature_english')
  assert.deepEqual(s.forms.F2.terms, [3, 3, 2])
  assert.deepEqual(s.forms.F3.terms, [3, 3, 1])
  assert.ok(s.forms.F2.termsStated && s.forms.F3.termsStated)
})

test('Zambian Languages: 2/2/2 in Form 2 and 3/3/3 in Form 3 — fifteen tasks', () => {
  const s = getSecondarySubject('zambian_languages')
  assert.deepEqual(s.forms.F2.terms, [2, 2, 2])
  assert.deepEqual(s.forms.F3.terms, [3, 3, 3])
  assert.equal(s.forms.F2.tasks + s.forms.F3.tasks, 15)
})

test('the seven Zambian languages carry the printed codes', () => {
  const codes = (value) => getSecondarySubject(value).variants.map((v) => [v.value, v.code])
  assert.deepEqual(codes('zambian_languages'), [
    ['lunda', '1211'], ['luvale', '1212'], ['kiikaonde', '1213'], ['icibemba', '1214'],
    ['chitonga', '1215'], ['cinyanja', '1216'], ['silozi', '1217'],
  ])
  assert.deepEqual(codes('literature_zambian_languages').map((x) => x[1]),
    ['1321', '1322', '1323', '1324', '1325', '1326', '1327'])
})

test('multiple-choice: allowed for French and Chinese, avoided elsewhere', () => {
  assert.equal(getSecondarySubject('french').mcq, 'allowed')
  assert.equal(getSecondarySubject('chinese').mcq, 'allowed')
  for (const v of ['english', 'literature_english', 'zambian_languages', 'literature_zambian_languages']) {
    assert.equal(getSecondarySubject(v).mcq, 'avoid', v)
  }
})

test('the scheme\'s two self-contradictions are surfaced, not resolved silently', () => {
  assert.ok(getSecondarySubject('literature_zambian_languages').discrepancies.length > 0)
  assert.ok(getSecondarySubject('zambian_languages').discrepancies.length > 0)
})

/* ── Structure ───────────────────────────────────────────────────────── */

test('forms are Form 2 and Form 3 only', () => {
  assert.deepEqual(SEC_FORMS.map((f) => f.value), ['F2', 'F3'])
})

test('revised Bloom levels, six of them', () => {
  assert.deepEqual(SEC_BLOOM_LEVELS,
    ['Remembering', 'Understanding', 'Applying', 'Analysing', 'Evaluating', 'Creating'])
})

test('every task type a subject lists exists, and its EoC belongs to that subject', () => {
  for (const s of SEC_SUBJECTS) {
    const eocIds = new Set(s.eocs.map((e) => e.id))
    for (const { type, eoc } of s.taskTypes) {
      assert.ok(SEC_TASK_TYPES[type], `${s.value}: unknown task type ${type}`)
      assert.ok(eocIds.has(eoc), `${s.value}/${type}: EoC ${eoc} is not one of its EoCs`)
    }
  }
})

test('every task type uses a marking style the SBA task schema validates', () => {
  const allowed = new Set(Object.values(SEC_MARKING))
  for (const [id, t] of Object.entries(SEC_TASK_TYPES)) {
    assert.ok(allowed.has(t.marking), `${id}: ${t.marking}`)
    assert.ok(['oral', 'written', 'project'].includes(t.mode), id)
  }
})

test('oral tasks are observation-marked, projects are project-rubric marked', () => {
  for (const [id, t] of Object.entries(SEC_TASK_TYPES)) {
    if (t.mode === 'project') assert.equal(t.marking, 'project_rubric', id)
    if (t.marking === 'oral_observation') assert.equal(t.mode, 'oral', id)
  }
})

/* ── The blueprint ───────────────────────────────────────────────────── */

test('every subject × form blueprint has the scheme\'s task count and adds up exactly', () => {
  for (const s of SEC_SUBJECTS) {
    for (const f of SEC_FORMS) {
      const bp = buildSecondaryBlueprint(s.value, f.value)
      assert.equal(bp.columns.length, s.forms[f.value].tasks, `${s.value}/${f.value} count`)
      assert.equal(bp.columns.reduce((a, c) => a + c.marks, 0), bp.total, `${s.value}/${f.value} marks`)
      assert.equal(checkMarkBudget(bp).status, 'exact')
    }
  }
})

test('every blueprint slot is a task type its subject offers', () => {
  for (const s of SEC_SUBJECTS) {
    for (const f of SEC_FORMS) {
      for (const c of buildSecondaryBlueprint(s.value, f.value).columns) {
        assert.ok(resolveSecondaryTaskType(s.value, c.type), `${s.value}/${f.value}/${c.key}: ${c.type}`)
      }
    }
  }
})

test('every blueprint slot has a term, and the spread matches tasks-per-term', () => {
  for (const s of SEC_SUBJECTS) {
    for (const f of SEC_FORMS) {
      const bp = buildSecondaryBlueprint(s.value, f.value)
      const per = [0, 0, 0]
      bp.columns.forEach((c) => { per[Number(c.term.slice(-1)) - 1] += 1 })
      const stated = s.forms[f.value].terms
      // No stated spread → an even one (5 tasks → 2/2/1), never all in one term.
      assert.deepEqual(per, stated || evenMarkSplit(bp.taskCount, 3), `${s.value}/${f.value}`)
    }
  }
})

test('the suggested rotation covers every Element of Construct in each form', () => {
  // The scheme asks SBA to draw on all four; the shipped suggestion should
  // already satisfy it so a teacher who accepts the defaults is compliant.
  // Literature in Zambian Languages is the exception by design: Form 2 is poetry
  // and story, Form 3 prose and drama, so coverage is across the two years.
  for (const s of SEC_SUBJECTS) {
    if (s.value === 'literature_zambian_languages') continue
    for (const f of SEC_FORMS) {
      const bp = buildSecondaryBlueprint(s.value, f.value)
      const cov = eocCoverage(s, bp.columns.map((c) => c.eoc))
      assert.deepEqual(cov.missing, [], `${s.value}/${f.value} misses ${cov.missing.join(',')}`)
    }
  }
})

test('Literature in Zambian Languages covers all four EoCs across the two forms', () => {
  const s = getSecondarySubject('literature_zambian_languages')
  const eocs = [...buildSecondaryBlueprint(s.value, 'F2').columns, ...buildSecondaryBlueprint(s.value, 'F3').columns].map((c) => c.eoc)
  assert.deepEqual(eocCoverage(s, eocs).missing, [])
})

test('evenMarkSplit: remainder goes to the earliest tasks', () => {
  assert.deepEqual(evenMarkSplit(100, 6), [17, 17, 17, 17, 16, 16])
  assert.deepEqual(evenMarkSplit(90, 5), [18, 18, 18, 18, 18])
  assert.deepEqual(evenMarkSplit(100, 7), [15, 15, 14, 14, 14, 14, 14])
  assert.equal(evenMarkSplit(100, 9).reduce((a, b) => a + b, 0), 100)
  assert.deepEqual(evenMarkSplit(10, 0), [])
})

test('checkMarkBudget reports how far over or under, not just a boolean', () => {
  const bp = buildSecondaryBlueprint('english', 'F2')
  const over = checkMarkBudget(bp, { 'F2-1': 25 })
  assert.equal(over.status, 'over')
  assert.equal(over.diff, 8)
  const under = checkMarkBudget(bp, { 'F2-1': 10, 'F2-2': 10 })
  assert.equal(under.status, 'under')
  assert.equal(under.diff, -14)
  // Garbage in an override falls back to the default rather than counting as 0.
  assert.equal(checkMarkBudget(bp, { 'F2-1': 'abc' }).status, 'exact')
  assert.equal(checkMarkBudget(null).status, 'exact')
})

test('blueprint for an unknown subject or form is null', () => {
  assert.equal(buildSecondaryBlueprint('physics', 'F2'), null)
  assert.equal(buildSecondaryBlueprint('english', 'F4'), null)
})

test('the blueprint carries the project that sits outside the per-form budget', () => {
  assert.equal(buildSecondaryBlueprint('french', 'F2').project.marks, 20)
  assert.equal(buildSecondaryBlueprint('english', 'F2').project, null)
})

/* ── Request resolution ──────────────────────────────────────────────── */

const GOOD = { subject: 'english', form: 'F2', taskType: 'role_play', marks: 17, term: 'Term 1' }

test('a good English request resolves, defaulting the EoC from the task type', () => {
  const r = resolveSecondaryRequest(GOOD)
  assert.equal(r.ok, true, r.errors.join(' '))
  assert.equal(r.value.eoc, 'EoC2')
  assert.equal(r.value.marking, 'oral_observation')
  assert.equal(r.value.mode, 'oral')
  assert.equal(r.value.language, 'English')
  assert.equal(r.value.formLabel, 'Form 2')
})

test('an explicit EoC wins over the default, but only if the subject has it', () => {
  assert.equal(resolveSecondaryRequest({ ...GOOD, eoc: 'EoC4' }).value.eoc, 'EoC4')
  assert.equal(resolveSecondaryRequest({ ...GOOD, eoc: 'EoC9' }).value.eoc, 'EoC2')
})

test('Zambian Languages needs a variant and resolves its language and code', () => {
  const base = { subject: 'zambian_languages', form: 'F3', taskType: 'speech', marks: 11 }
  const missing = resolveSecondaryRequest(base)
  assert.equal(missing.ok, false)
  assert.ok(missing.errors.some((e) => /Zambian language/.test(e)))
  const r = resolveSecondaryRequest({ ...base, variant: 'icibemba' })
  assert.equal(r.ok, true, r.errors.join(' '))
  assert.equal(r.value.language, 'Icibemba (Bemba)')
  assert.equal(r.value.code, '1214')
  assert.equal(secondaryCodeFor('literature_zambian_languages', 'silozi'), '1327')
  assert.equal(secondaryLanguageFor('english'), 'English')
})

test('primary grades, unknown subjects and foreign task types are refused', () => {
  assert.equal(resolveSecondaryRequest({ ...GOOD, form: 'G5' }).ok, false)
  assert.equal(resolveSecondaryRequest({ ...GOOD, subject: 'physics' }).ok, false)
  // Poetry analysis is a Literature task, not an English Language one.
  assert.equal(resolveSecondaryRequest({ ...GOOD, taskType: 'poetry_analysis' }).ok, false)
})

test('marks are bounded', () => {
  assert.equal(resolveSecondaryRequest({ ...GOOD, marks: 0 }).ok, false)
  assert.equal(resolveSecondaryRequest({ ...GOOD, marks: 61 }).ok, false)
  assert.equal(resolveSecondaryRequest({ ...GOOD, marks: 'x' }).ok, false)
  assert.equal(resolveSecondaryRequest({ ...GOOD, marks: 20.4 }).value.marks, 20)
})

test('Bloom levels are filtered to the revised set and capped at three', () => {
  const r = resolveSecondaryRequest({ ...GOOD, bloomLevels: ['Knowledge', 'Applying', 'Creating', 'Analysing', 'Evaluating'] })
  assert.deepEqual(r.value.bloomLevels, ['Applying', 'Creating', 'Analysing'])
})

test('an unknown term is dropped rather than trusted', () => {
  assert.equal(resolveSecondaryRequest({ ...GOOD, term: 'Term 4' }).value.term, '')
})

test('secondaryTaskTypesFor returns label, mode, marking and default EoC', () => {
  const t = secondaryTaskTypesFor('french').find((x) => x.value === 'translation')
  assert.deepEqual([t.label, t.mode, t.marking, t.eoc], ['Translation', 'written', 'answer_key', 'EoC1'])
  assert.deepEqual(secondaryTaskTypesFor('nope'), [])
})

/* ── Neutrality ──────────────────────────────────────────────────────── */

const FORBIDDEN = [
  [/\bfrom\s+['"]react(-dom)?['"]/, 'React'],
  [/\bdocument\s*\./, 'the DOM'],
  [/\bwindow\s*\./, 'the DOM'],
  [/\bnew\s+DOMParser\b/, 'DOMParser'],
  [/\blocalStorage\b/, 'localStorage'],
  [/\bfrom\s+['"]firebase(-admin)?/, 'a Firebase SDK'],
  [/\bfrom\s+['"]docx['"]/, 'docx'],
  [/\brequire\s*\(/, 'CommonJS require'],
  [/\bfrom\s+['"][^'"]*\/src\//, 'something in src/'],
]

test('spec.js imports nothing a Cloud Function or the browser cannot both load', () => {
  const here = dirname(fileURLToPath(import.meta.url))
  const code = readFileSync(join(here, 'spec.js'), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:])\/\/.*$/gm, '$1')
  for (const [re, what] of FORBIDDEN) {
    assert.ok(!re.test(code), `spec.js uses ${what}`)
  }
  assert.ok(!/^\s*import\s/m.test(code), 'spec.js should be dependency-free')
})

if (!process.exitCode) console.log(`sbaSecondary spec — ${passed} checks passed`)
