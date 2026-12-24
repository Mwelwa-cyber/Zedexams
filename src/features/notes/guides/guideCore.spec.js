/**
 * Teacher's Guides: every guide is whole, and its answers agree with the
 * learner note and practice quiz it sits beside.
 *
 * The guide repeats the quiz answers so a teacher can mark without opening
 * the quiz. A repeated answer can drift: if a question bank is rewritten and
 * the guide is not, a teacher marks learners wrong for a right answer. The
 * check below reads the bank in the Grade-7 bundle and fails on any letter
 * that no longer matches.
 */
import { describe, it, expect } from 'vitest'
import seed from '../seed/grade7Seed.json'
import { isReaderNote } from '../reader/readerCore'
import { TEACHER_GUIDES, HELD_GUIDES } from './teacherGuides'
import heldNotes from './data/heldNotes.json'
import {
  topicNumber, compareTopics, groupNotesBySubject, guideTiming, validateGuide,
  heldNotesFromBundle, withHeldTopics,
} from './guideCore'
import { GUIDE_FILES, HELD_KEYS, gradeHasHeldGuides, guideKeyForTopic, loadGuide } from './guideIndex'

const noteByKey = new Map((seed.notes || []).map((n) => [n.seedKey, n]))

describe('every Teacher\'s Guide', () => {
  const entries = Object.entries(TEACHER_GUIDES)

  it('there is at least one guide', () => {
    expect(entries.length).toBeGreaterThan(0)
  })

  it.each(entries)('%s is whole', (key, guide) => {
    expect(validateGuide(guide, key)).toEqual([])
  })

  it.each(entries)('%s goes with a learner note in the reader format', (key, guide) => {
    const note = noteByKey.get(key)
    expect(note, `${key} has no note in the Grade-7 bundle`).toBeTruthy()
    expect(isReaderNote(note.blocks)).toBe(true)
    expect(guide.title).toBe(note.title)
    expect(guide.subject).toBe(note.subject)
    expect(String(guide.grade)).toBe(String(note.grade))
  })

  it.each(entries)('%s has the same quiz answers as the practice quiz', (key, guide) => {
    const note = noteByKey.get(key)
    const quizBlock = (note?.blocks || []).find((b) => b.type === 'quiz')
    const bank = quizBlock ? seed.quizzes?.[quizBlock.quizKey] : null
    expect(bank, `${key} has no practice quiz bank`).toBeTruthy()
    expect(guide.answers.quiz.map((q) => q.letter)).toEqual(bank.map((q) => 'ABCD'[q.answer]))
  })

  it.each(entries)('%s answers every Check yourself question in the note', (key, guide) => {
    const note = noteByKey.get(key)
    const checks = (note?.blocks || []).filter((b) => b.type === 'sectioncheck')
    const quick = (note?.blocks || []).filter((b) => b.type === 'quickcheck')
    expect(guide.answers.sectionChecks.length).toBe(checks.length)
    expect(guide.answers.quickChecks.length).toBe(quick.length)
  })
})

describe('guides held for notes not yet in the reader format', () => {
  const entries = Object.entries(HELD_GUIDES)

  it.each(entries)('%s is whole and matches its note and quiz', (key, guide) => {
    expect(validateGuide(guide, key)).toEqual([])
    const note = noteByKey.get(key)
    expect(note, `${key} has no note in the Grade-7 bundle`).toBeTruthy()
    expect(guide.title).toBe(note.title)
    const quizBlock = (note.blocks || []).find((b) => b.type === 'quiz')
    const bank = quizBlock ? seed.quizzes?.[quizBlock.quizKey] : null
    expect(guide.answers.quiz.map((q) => q.letter)).toEqual((bank || []).map((q) => 'ABCD'[q.answer]))
    expect(guide.answers.sectionChecks.length).toBe(note.blocks.filter((b) => b.type === 'sectioncheck').length)
    expect(guide.answers.quickChecks.length).toBe(note.blocks.filter((b) => b.type === 'quickcheck').length)
  })

  it.each(entries)('%s: its note is still not a reader note (move the guide to TEACHER_GUIDES once it is)', (key) => {
    expect(isReaderNote(noteByKey.get(key).blocks)).toBe(false)
  })

  it('no key is both live and held', () => {
    for (const [key] of entries) expect(TEACHER_GUIDES[key]).toBeUndefined()
  })
})

describe('the guide index', () => {
  it('lists every guide, once', () => {
    const keys = GUIDE_FILES.flatMap((f) => f.keys)
    expect(new Set(keys).size).toBe(keys.length)
    expect([...keys].sort()).toEqual([...Object.keys(TEACHER_GUIDES), ...Object.keys(HELD_GUIDES)].sort())
    expect([...HELD_KEYS].sort()).toEqual(Object.keys(HELD_GUIDES).sort())
  })

  it('puts each key in the file that holds it', async () => {
    for (const file of GUIDE_FILES) {
      expect(Object.keys((await file.load()).default).sort()).toEqual([...file.keys].sort())
    }
  })

  it('finds a guide by the note\'s seedKey, and loads it', async () => {
    expect(guideKeyForTopic({ seedKey: 'g7sci_ss_1_1' })).toBe('g7sci_ss_1_1')
    expect((await loadGuide('g7sci_ss_1_1')).title).toBe('1.1 What is Democracy?')
  })

  it('has nothing for a note with no guide, or no seedKey', async () => {
    expect(guideKeyForTopic({ seedKey: 'no_such_note' })).toBe('')
    expect(guideKeyForTopic({})).toBe('')
    expect(guideKeyForTopic(null)).toBe('')
    expect(await loadGuide('no_such_note')).toBeNull()
  })
})

describe('held topics on the teacher page', () => {
  const heldKeys = Object.keys(HELD_GUIDES)

  it('data/heldNotes.json is the bundle\'s copy of every held note (npm run sync:held-guide-notes)', () => {
    expect(heldNotes).toEqual(heldNotesFromBundle(seed, HELD_GUIDES))
    expect(heldNotes.map((n) => n.seedKey).sort()).toEqual([...heldKeys].sort())
  })

  it('adds a teacher-only topic for each held guide of the grade', () => {
    const topics = withHeldTopics([], heldNotes, '7')
    expect(topics).toHaveLength(heldKeys.length)
    expect(topics.every((t) => t.learnerReady === false && t.id === `held:${t.seedKey}`)).toBe(true)
    expect(withHeldTopics([], heldNotes, '6')).toEqual([])
  })

  it('keeps published notes first and never lists a topic twice', () => {
    const published = { id: 'doc1', seedKey: heldKeys[0], title: 'x', subject: 's', grade: '7', blocks: [] }
    const topics = withHeldTopics([published], heldNotes, '7')
    expect(topics[0]).toBe(published)
    expect(topics.filter((t) => t.seedKey === heldKeys[0])).toHaveLength(1)
  })

  it('finds a held guide only for a held topic', () => {
    expect(guideKeyForTopic({ seedKey: heldKeys[0], learnerReady: false })).toBe(heldKeys[0])
    expect(guideKeyForTopic({ seedKey: heldKeys[0] })).toBe('')
    expect(guideKeyForTopic({ seedKey: 'g7sci_ss_1_1', learnerReady: false })).toBe('')
  })

  it('knows which grades have held guides', () => {
    const grades = new Set(Object.values(HELD_GUIDES).map((g) => String(g.grade)))
    for (const g of ['4', '5', '6', '7']) expect(gradeHasHeldGuides(g)).toBe(grades.has(g))
    expect(gradeHasHeldGuides('7')).toBe(true)
    expect(gradeHasHeldGuides(7)).toBe(true)
    expect(gradeHasHeldGuides('4')).toBe(false)
  })
})

describe('topic order', () => {
  it('reads the topic number from the title', () => {
    expect(topicNumber('2.1 Diseases')).toEqual([2, 1])
    expect(topicNumber('10 Revision')).toEqual([10, 0])
  })

  it('sorts 2.10 after 2.9 and unnumbered titles last', () => {
    const titles = ['Extra reading', '2.10 B', '2.9 A', '1.2 C', '1.1 D']
    const sorted = titles.map((title) => ({ title })).sort(compareTopics).map((n) => n.title)
    expect(sorted).toEqual(['1.1 D', '1.2 C', '2.9 A', '2.10 B', 'Extra reading'])
  })

  it('groups notes by subject, each in topic order', () => {
    const groups = groupNotesBySubject([
      { subject: 'Social Studies', title: '1.2 B' },
      { subject: 'Integrated Science', title: '2.1 Diseases' },
      { subject: 'Social Studies', title: '1.1 A' },
    ])
    expect(groups.map((g) => [g.subject, g.notes.map((n) => n.title)])).toEqual([
      ['Integrated Science', ['2.1 Diseases']],
      ['Social Studies', ['1.1 A', '1.2 B']],
    ])
  })
})

describe('validateGuide', () => {
  it('names what is missing', () => {
    const problems = validateGuide({ noteKey: 'x', title: 'X', grade: '7', subject: 'S', minutesPerPeriod: 40, periods: [{}] }, 'x')
    expect(problems.some((p) => p.includes('period 1 has no background'))).toBe(true)
    expect(problems.some((p) => p.includes('quiz answers'))).toBe(true)
  })

  it('works out the teaching time', () => {
    expect(guideTiming(TEACHER_GUIDES.g7sci_ss_1_1)).toEqual({ periods: 3, minutes: 40 })
  })
})
