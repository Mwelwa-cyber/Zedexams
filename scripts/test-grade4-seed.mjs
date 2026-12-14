#!/usr/bin/env node
/**
 * Validates the Grade 4 new-curriculum seed bundle
 * (src/features/notes/seed/grade4Seed.json) that the admin importer ships
 * beside the Grade 7 one:
 *   - the two Human Body notes (4.1.1, 4.1.2) are reader-format Grade 4
 *     Integrated Science notes, so the import does not skip them;
 *   - their blocks pass the study-note write schema (Firestore-safe);
 *   - each note's end quiz has a bank of 10 that converts cleanly through
 *     the same rowToQuestion path seedImport.js uses;
 *   - every [[tap word]] has a glossary entry, and every picture exists;
 *   - no title is shared with the Grade 7 bundle (banks are keyed by title,
 *     and the importer walks both bundles as one);
 *   - Grade 4 notes are for teachers only: Grade 4 stays closed to learners.
 *
 * Run: npm run test:grade4-seed  (also via npm run test:all)
 */

import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isReaderNote } from '../src/features/notes/reader/readerCore.js'
import { isTeacherOnlyNoteGrade, isLearnerGrade } from '../src/config/curriculum.js'

const { studyBlocksWriteSchema } = await import('../src/features/notes/lib/studySchema.js')
const { rowToQuestion } = await import('../src/utils/csvQuizImport.js')

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (p) => JSON.parse(readFileSync(join(REPO, p), 'utf8'))
const bundle = read('src/features/notes/seed/grade4Seed.json')
const grade7 = read('src/features/notes/seed/grade7Seed.json')

let pass = 0, fail = 0
function test(name, fn) { try { fn(); pass++; console.log(`  ok  ${name}`) } catch (e) { fail++; console.log(`  XX  ${name} — ${e.message}`) } }
function assert(c, m) { if (!c) throw new Error(m || 'assertion failed') }

// Mirrors buildSeedQuestions' item→CSV-row mapping in seedImport.js.
function itemToRow(it, topic) {
  const opts = Array.isArray(it.options) ? it.options : []
  const letter = 'ABCD'[it.answer] || String((Number(it.answer) || 0) + 1)
  return ['mcq', String(it.q || ''), String(opts[0] || ''), String(opts[1] || ''), String(opts[2] || ''), String(opts[3] || ''),
    letter, '', topic || '', '1', '', String(it.explanation || ''), it.image ? `/notes/${it.image}` : '']
}

console.log('\ngrade-4 seed bundle (new curriculum)')

const EXPECTED = [
  ['g4sci_n_4_1_1', '4.1.1 The Respiratory System'],
  ['g4sci_n_4_1_2', '4.1.2 The Blood Circulatory System'],
]

test('two Human Body notes, two quiz banks', () => {
  assert(bundle.notes.length === EXPECTED.length, `notes=${bundle.notes.length}`)
  assert(Object.keys(bundle.quizzes).length === EXPECTED.length, `banks=${Object.keys(bundle.quizzes).length}`)
})

for (const [key, title] of EXPECTED) {
  test(`${title} is a reader-format Grade 4 Integrated Science note with an end quiz of 10`, () => {
    const n = bundle.notes.find((x) => x.seedKey === key)
    assert(n && n.title === title, `${title} missing or retitled`)
    assert(n.subject === 'Integrated Science' && n.grade === '4', `filed under ${n.subject} grade ${n.grade}`)
    assert(isReaderNote(n.blocks), 'not in the reader format, so the admin import would skip it')
    const r = studyBlocksWriteSchema.safeParse(n.blocks)
    assert(r.success, `write schema: ${r.error?.issues?.[0]?.message}`)
    const types = n.blocks.map((b) => b.type)
    assert(!types.includes('picslot'), 'a picture spot leaked into the seed')
    const after = types.slice(types.lastIndexOf('heading') + 1)
    assert(after.filter((t) => t === 'sectioncheck').length >= 3, 'expected section checks after the last heading')
    const quiz = n.blocks.find((b) => b.type === 'quiz')
    assert(quiz && quiz.quizKey === title, 'quiz bank should be named after the note')
    const bank = bundle.quizzes[quiz.quizKey] || []
    assert(bank.length === 10 && quiz.questionCount === 10, `bank=${bank.length} count=${quiz.questionCount}`)
  })
}

test('every quiz item converts cleanly with its answer intact', () => {
  for (const [key, items] of Object.entries(bundle.quizzes)) {
    for (const it of items) {
      const res = rowToQuestion(itemToRow(it, key))
      assert(res.status !== 'error', `${key}: ${res.errors?.[0]}`)
      assert(res.question.correctAnswer === it.answer, `${key}: answer index drifted`)
    }
  }
})

test('every [[tap word]] has a glossary entry', () => {
  for (const n of bundle.notes) {
    const gloss = new Set(n.blocks.filter((b) => b.type === 'glossary').flatMap((b) => b.entries.map((e) => e.word.toLowerCase())))
    for (const m of JSON.stringify(n.blocks).matchAll(/\[\[(.+?)\]\]/g)) {
      assert(gloss.has(m[1].toLowerCase()), `${n.seedKey}: [[${m[1]}]] has no glossary entry`)
    }
  }
})

test('every picture the notes use exists in public/notes/', () => {
  for (const n of bundle.notes) {
    for (const b of n.blocks) {
      if (b.type !== 'image') continue
      assert(String(b.url).startsWith('/notes/'), `bad url ${b.url}`)
      assert(existsSync(join(REPO, 'public', b.url)), `missing public${b.url}`)
    }
  }
})

test('no seed key or title is shared with the Grade 7 bundle', () => {
  const keys = new Set(grade7.notes.map((n) => n.seedKey))
  const titles = new Set([...grade7.notes.map((n) => n.title), ...Object.keys(grade7.quizzes)])
  for (const n of bundle.notes) {
    assert(!keys.has(n.seedKey), `seedKey ${n.seedKey} is also in grade7Seed.json`)
    assert(!titles.has(n.title), `title "${n.title}" is also in grade7Seed.json`)
  }
})

test('Grade 4 notes are for teachers only, and Grade 4 stays closed to learners', () => {
  assert(isTeacherOnlyNoteGrade('4') && isTeacherOnlyNoteGrade(4), 'Grade 4 should be a teacher-only notes grade')
  assert(!isTeacherOnlyNoteGrade('7'), 'Grade 7 notes stay on the learner side')
  assert(!isLearnerGrade(4), 'listing Grade 4 notes for teachers must not open Grade 4 to learners')
  for (const n of bundle.notes) assert(String(n.grade) === '4', `${n.seedKey} should be Grade 4`)
})

console.log(`\n${pass} passed, ${fail} failed`)
if (fail) process.exit(1)
