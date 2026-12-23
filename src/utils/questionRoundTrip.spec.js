/**
 * Save, reopen, save again without touching anything: the stored question must
 * come out the same. Each field here was once missing from the reopen half, so
 * the second save wrote an empty default over it.
 */
import { describe, it, expect } from 'vitest'
import { clearedQuestionFields, normalizeQuestionPayload } from './questionWritePayload.js'
import { buildQuizDisplaySections, hydrateQuizSections, serializeQuizSections } from './quizSections.js'
import { isQuestionCorrect } from './quizScoring.js'

const reopen = (stored, passages = []) => {
  const { sections, parts } = hydrateQuizSections([{ id: 'q1', ...stored }], passages)
  return { sections, question: serializeQuizSections(sections, parts).questions[0] }
}
const saveAgain = async (stored, passages) => {
  const first = await normalizeQuestionPayload(stored, 1)
  const second = await normalizeQuestionPayload(reopen(first, passages).question, 1)
  return { first, second }
}

const IMAGES = [
  { url: 'https://x.test/a.png', alt: 'Figure A', width: 'medium' },
  { url: 'https://x.test/b.png', alt: '', width: 'full' },
]
const MCQ = { type: 'mcq', text: 'Which one?', options: ['a', 'b', 'c', 'd'], correctAnswer: 1, marks: 1 }

describe('a question survives being reopened and saved', () => {
  it('keeps the extra figures', async () => {
    const { first, second } = await saveAgain({ ...MCQ, images: IMAGES })
    expect(first.images).toHaveLength(2)
    expect(second.images).toEqual(first.images)
  })

  it('keeps the extra figures of a question inside a passage', async () => {
    const passages = [{ id: 'p1', title: 'Story', passageText: 'Once.', order: 1 }]
    const { second } = await saveAgain({ ...MCQ, passageId: 'p1', images: IMAGES }, passages)
    expect(second.passageId).toBe('p1')
    expect(second.images).toHaveLength(2)
  })

  it('keeps a hotspot answer region', async () => {
    const correctRegion = { x: 0.3, y: 0.6, radius: 0.1 }
    const { second } = await saveAgain({
      type: 'hotspot', text: 'Tap the heart', options: [], imageUrl: 'https://x.test/h.png', correctRegion, marks: 1,
    })
    expect(second.correctRegion).toEqual(correctRegion)
  })

  it.each([['tolerance'], ['numericTolerance']])('keeps a tolerance stored as %s only, under both names', async (name) => {
    const other = name === 'tolerance' ? 'numericTolerance' : 'tolerance'
    const stored = { type: 'numeric', text: 'Pi?', options: [], correctAnswer: 3.14, marks: 1, [name]: 0.5, [other]: 0 }
    const second = await normalizeQuestionPayload(reopen(stored).question, 1)
    expect(second.tolerance).toBe(0.5)
    expect(second.numericTolerance).toBe(0.5)
  })

  it('marks a learner with the stored tolerance and hotspot region', () => {
    const { questions } = buildQuizDisplaySections([
      { id: 'n', order: 1, type: 'numeric', text: 'Pi?', correctAnswer: 3.14, tolerance: 0.05, numericTolerance: 0 },
      { id: 'p', order: 2, type: 'numeric', text: 'Pi?', correctAnswer: 3.14, tolerance: 0, numericTolerance: 0.05, passageId: 'p1' },
      { id: 'h', order: 3, type: 'hotspot', text: 'Tap', imageUrl: 'https://x.test/h.png', correctRegion: { x: 0.5, y: 0.5, radius: 0.1 } },
    ], [{ id: 'p1', order: 2 }])
    const byId = id => questions.find(q => q.id === id)
    for (const id of ['n', 'p']) {
      expect(isQuestionCorrect(byId(id), 3.17)).toBe(true)
      expect(isQuestionCorrect(byId(id), 3.3)).toBe(false)
    }
    expect(isQuestionCorrect(byId('h'), { x: 0.5, y: 0.5 })).toBe(true)
  })

  it('lets an Assessment Studio edit of the tolerance win after a reopen', async () => {
    const { question } = reopen({ type: 'numeric', text: 'Pi?', options: [], correctAnswer: 3.14, tolerance: 0.5, numericTolerance: 0.5 })
    const saved = await normalizeQuestionPayload({ ...question, numericTolerance: 0 }, 1)
    expect(saved.tolerance).toBe(0)
  })

  it('keeps the oral flag, script, level tags, outcome and bank source', async () => {
    const tags = {
      oral: true, teacherScript: 'Say the sound.', difficulty: 'hard', bloom: 'apply',
      activityType: 'tracing', learningOutcome: 'Count to ten', sourceBankId: 'bank1',
    }
    const { first, second } = await saveAgain({ ...MCQ, ...tags })
    expect(first).toMatchObject(tags)
    expect(second).toMatchObject(tags)
  })
})

describe('the studio’s Lock and teacher-edited marks', () => {
  it('survive a save and reopen, and unlocking is saved too', async () => {
    const { first, second } = await saveAgain({ ...MCQ, locked: true, teacherEdited: true })
    expect(first).toMatchObject({ locked: true, teacherEdited: true })
    expect(second).toMatchObject({ locked: true, teacherEdited: true })
    const { question } = reopen({ ...MCQ, locked: true })
    expect(question.locked).toBe(true)
    expect(clearedQuestionFields({ ...question, locked: false })).toContain('locked')
    expect((await saveAgain(MCQ)).first).not.toHaveProperty('locked')
  })
})

describe('switching an optional field off', () => {
  it('names what the save must remove from the stored question', () => {
    const { question } = reopen({ ...MCQ, oral: true, teacherScript: 'Say it.', difficulty: 'hard', bloom: 'apply' })
    expect(clearedQuestionFields(question)).toEqual(['locked', 'teacherEdited'])
    expect(clearedQuestionFields({ ...question, locked: true, teacherEdited: true, oral: false, teacherScript: ' ', difficulty: '' }))
      .toEqual(['oral', 'teacherScript', 'difficulty'])
  })

  it('leaves alone a field the question does not carry', () => {
    expect(clearedQuestionFields({ text: 'An old draft' })).toEqual([])
  })
})

describe('a formatted written answer', () => {
  const half = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'mathFraction', attrs: { whole: '', num: '1', den: '2' } }] }] }
  const stored = correctAnswer => ({ type: 'short_answer', text: 'Half of 1?', options: [], correctAnswer, marks: 1 })

  it('is saved whole and reopens as the same document', async () => {
    const { first, second } = await saveAgain(stored(half))
    expect(first.correctAnswer).toBe(JSON.stringify(half))
    expect(reopen(first).question.correctAnswer).toEqual(half)
    expect(second.correctAnswer).toBe(first.correctAnswer)
  })

  it('is saved as readable text when it is too long to keep formatted', async () => {
    const long = { type: 'doc', content: Array.from({ length: 12 }, () => half.content[0]) }
    const { first } = await saveAgain(stored(long))
    expect(first.correctAnswer).toContain('1/2')
    expect(first.correctAnswer).not.toMatch(/\{|object Object/)
  })

  it('leaves an ordinary answer as it was typed', async () => {
    const { first, second } = await saveAgain(stored('17/20'))
    expect([first.correctAnswer, second.correctAnswer]).toEqual(['17/20', '17/20'])
  })
})
