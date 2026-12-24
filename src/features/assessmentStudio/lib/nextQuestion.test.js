/**
 * Unit tests for nextQuestion — what "Add another question" adds.
 * Run: node src/features/assessmentStudio/lib/nextQuestion.test.js   (npm run test:next-question)
 */

import assert from 'node:assert/strict'
import { nextQuestionSpec } from './nextQuestion.js'
import { endOfPaper } from './sectionPart.js'
import { insertStandaloneSection, isQuestionBlank } from '../../../utils/quizSections.js'

let passed = 0
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); passed += 1 }
const ok = (cond, msg) => { assert.ok(cond, msg); passed += 1 }

const q = (id, question) => ({ id, kind: 'standalone', question: { localId: `l-${id}`, ...question } })

// The untouched starter paper: one blank multiple-choice question.
{
  const sections = [q('s1', { type: 'mcq', text: '', options: ['', '', '', ''], correctAnswer: 0, marks: 1 })]
  const spec = nextQuestionSpec(sections, null)
  eq(spec.anchorId, 's1', 'the new question follows the starter')
  eq(spec.overrides.options, ['', '', '', ''], 'same four empty options')
  const { sections: next } = insertStandaloneSection(sections, spec)
  eq(next.length, 2, 'the paper now has two questions — the blank starter is kept, not replaced')
  ok(isQuestionBlank(next[1].question), 'and the new one is blank')
}

// Same shape as the one before: option count and marks carry over.
{
  const sections = [q('s1', { type: 'mcq', text: 'x', options: ['a', 'b', 'c'], correctAnswer: 1, marks: 2, partId: 'A' })]
  const spec = nextQuestionSpec(sections, 0)
  eq(spec.partId, 'A', 'stays in the same section')
  eq(spec.overrides.options.length, 3, 'three options, like the question before')
  eq(spec.overrides.marks, 2, 'same marks')
  eq(spec.overrides.correctAnswer, 0, 'no answer carried over')
}

// True / False stays True / False.
{
  const sections = [q('s1', { type: 'mcq', text: 'x', options: ['True', 'False', '', ''], correctAnswer: 0, marks: 1 })]
  const next = nextQuestionSpec(sections, 0).overrides
  eq(next.options, ['True', 'False'], 'true/false is repeated as true/false, with no empty third and fourth choice')
  eq(next.type, 'tf', 'and as a True / False question')
}

// Short answer and essay repeat as themselves.
{
  const sections = [q('s1', { type: 'short_answer', text: 'x', correctAnswer: 'y', marks: 3, options: [] })]
  const spec = nextQuestionSpec(sections, 0)
  eq(spec.overrides.type, 'short_answer', 'short answer repeats')
  eq(spec.overrides.marks, 3, 'with its marks')
  eq(spec.overrides.correctAnswer, '', 'and no answer')
  eq(nextQuestionSpec([q('s1', { type: 'essay', text: 'x', options: [] })], 0).overrides.marks, 6, 'an essay with no marks set gets the essay default')
}

// The reference is the nearest question in the SAME section.
{
  const sections = [
    q('s1', { type: 'short_answer', text: 'x', options: [], marks: 2, partId: 'A' }),
    q('s2', { type: 'mcq', text: 'x', options: ['a', 'b', 'c', 'd'], marks: 1, partId: 'B' }),
    { id: 'p1', kind: 'passage', partId: 'A', passage: { localId: 'lp1', questions: [] } },
  ]
  const spec = nextQuestionSpec(sections, 2)
  eq(spec.anchorId, 'p1', 'inserted after the passage')
  eq(spec.partId, 'A', 'in the passage’s section')
  eq(spec.overrides.type, 'short_answer', 'shaped like the last question of that section, not the other one')
}

// No question before it in this section → a plain multiple-choice question.
{
  const sections = [{ id: 'pb', kind: 'pagebreak' }]
  const spec = nextQuestionSpec(sections, 0)
  eq(spec.overrides.type, 'mcq', 'defaults to multiple choice')
  eq(spec.overrides.options.length, 4, 'with four options')
}

// A structured type has no obvious "same again": the picker opens instead.
eq(nextQuestionSpec([q('s1', { type: 'diagram', text: 'x', options: [] })], 0), null, 'after a diagram question the block picker opens')
eq(nextQuestionSpec([q('s1', { type: 'fill_blanks', statements: [{ text: 'x' }] })], 0), null, 'and after a word-bank block')

// Out-of-range and empty inputs.
eq(nextQuestionSpec([], null).anchorId, null, 'an empty paper gets a first question')
eq(nextQuestionSpec([q('s1', { type: 'mcq', options: ['', ''] })], 99).anchorId, 's1', 'an out-of-range index means after the last block')

// "At the end" is after the last block the teacher SEES, in its section — not
// the last one in the list.
{
  const parts = [{ id: 'A', order: 0 }, { id: 'B', order: 1 }]
  const sections = [
    q('b1', { type: 'mcq', partId: 'B' }), q('a1', { type: 'mcq', partId: 'A' }), q('loose', { type: 'mcq' }),
  ]
  const at = (spot) => `${spot.index}:${spot.partId}`
  eq(at(endOfPaper(sections, parts, 0)), '0:B', 'loose questions first: the paper ends in Section B')
  eq(at(endOfPaper(sections, parts, 9)), '2:null', 'loose questions last: it ends on them')
  eq(at(endOfPaper(sections.slice(1, 2), parts, 0)), '0:A', 'an empty last section does not count')
  eq(at(endOfPaper([], parts, 0)), 'null:null', 'an empty paper has no last block')
}

console.log(`✓ next-question: ${passed} assertions passed`)
