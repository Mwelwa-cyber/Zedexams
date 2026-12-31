/**
 * A question saved in the studio is written twice: into its paper
 * (normalizeQuestionPayload) and into the question bank
 * (sanitizeQuestionForBank). The two do not store its words alike, and the
 * search for a lost map (functions/questionBankImages) has to see one question
 * in both. This runs the site's own two writers against that search, because a
 * copy made up by hand once passed while no real question matched.
 */
import { createRequire } from 'node:module'
import { describe, it, expect } from 'vitest'
import { normalizeQuestionPayload } from './questionWritePayload.js'
import { hydrateQuizSections, serializeQuizSections } from './quizSections.js'
import { sanitizeQuestionForBank } from './questionBankCore.js'

const require = createRequire(import.meta.url)
const { askKey } = require('../../functions/questionBankImages/sharedPartsCore.js')

const doc = (...content) => ({ type: 'doc', content: [{ type: 'paragraph', content }] })
const text = (words, marks) => ({ type: 'text', text: words, ...(marks ? { marks } : {}) })
const node = (type, attrs) => ({ type, attrs })

const QUESTIONS = {
  'plain words': { text: 'Which town is north of the river?', options: ['Kitwe', 'Ndola'] },
  'words the editor holds as a document': { text: doc(text('Which town is “north” of the river & why?')), options: ['Kitwe', 'Ndola'] },
  'bold words': { text: doc(text('Which one is '), text('NOT', [{ type: 'bold' }]), text(' a fruit?')), options: ['Mango', 'Stone'] },
  'a fraction, and formatted choices': {
    text: doc(text('What is '), node('mathFraction', { whole: '1', num: '1', den: '2' }), text(' of 8?')),
    options: [doc(node('mathFraction', { whole: '', num: '3', den: '4' })), '12'],
  },
  'a formula': { text: doc(text('Simplify '), node('mathInline', { latex: '\\frac{x^{2}}{y}' })), options: ['x', 'y'] },
  'more than and less than': { text: doc(text('Which is true: 3 < 5 or 7 < 2?')), options: ['3 < 5', '7 < 2'] },
}

/** What a save writes to the paper and to the bank, from what the editor holds. */
async function save(question) {
  const { sections, parts } = hydrateQuizSections([question], [])
  const [serialized] = serializeQuizSections(sections, parts).questions
  return {
    paper: JSON.parse(JSON.stringify(await normalizeQuestionPayload(serialized, 1))),
    bank: JSON.parse(JSON.stringify(sanitizeQuestionForBank(serialized))),
  }
}

describe('a question in the bank finds its place in the paper it came from', () => {
  it.each(Object.entries(QUESTIONS))('%s', async (_name, { text: words, options }) => {
    const first = await save({ id: 'q1', type: 'mcq', text: words, options, correctAnswer: 0, marks: 1 })
    expect(askKey(first.paper)).toBeTruthy()
    expect(askKey(first.bank)).toBe(askKey(first.paper))
    // Opened and saved again since: the row in the bank is the one from before.
    const second = await save({ id: 'q1', ...first.paper })
    expect(askKey(second.paper)).toBe(askKey(first.bank))
    // The admin's import puts the paper's own question in the bank.
    expect(askKey(sanitizeQuestionForBank(first.paper))).toBe(askKey(second.paper))
  })

  it('gives every one of them a place of its own', async () => {
    const keys = await Promise.all(Object.values(QUESTIONS).map(async (q) => (
      askKey((await save({ id: 'q1', type: 'mcq', ...q, correctAnswer: 0, marks: 1 })).paper)
    )))
    expect(new Set(keys).size).toBe(keys.length)
  })
})
