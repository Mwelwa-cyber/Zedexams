/**
 * Teacher's Guides: the index of which notes have one, the held topics, and the
 * shape check.
 *
 * The guides themselves are not in this repository (it is public): they are in
 * the private bucket, and `npm run guides:upload` checks every one against the
 * learner note and practice quiz it goes with before it sends them. Here a
 * made-up guide stands in (fixtures/madeUpGuide.js).
 */
import { describe, it, expect } from 'vitest'
import seed from '../seed/grade7Seed.json'
import { isReaderNote } from '../reader/readerCore'
import heldNotes from './data/heldNotes.json'
import {
  topicNumber, compareTopics, groupNotesBySubject, guideTiming, validateGuide,
  heldNotesFromBundle, withHeldTopics,
} from './guideCore'
import { GUIDE_KEYS, HELD_KEYS, gradeHasHeldGuides, guideKeyForTopic, guideKeyIsKnown } from './guideIndex'
import { madeUpGuide } from './fixtures/madeUpGuide'

const noteByKey = new Map((seed.notes || []).map((n) => [n.seedKey, n]))
const liveKeys = GUIDE_KEYS.filter((k) => !HELD_KEYS.has(k))

describe('the guide index', () => {
  it('lists each guide once, held guides included', () => {
    expect(new Set(GUIDE_KEYS).size).toBe(GUIDE_KEYS.length)
    for (const key of HELD_KEYS) expect(GUIDE_KEYS).toContain(key)
  })

  it.each(liveKeys)('%s goes with a learner note in the reader format', (key) => {
    const note = noteByKey.get(key)
    expect(note, `${key} has no note in the Grade-7 bundle`).toBeTruthy()
    expect(isReaderNote(note.blocks)).toBe(true)
  })

  it.each([...HELD_KEYS])('%s: its note is still not a reader note (take it out of HELD_KEYS once it is)', (key) => {
    const note = noteByKey.get(key)
    expect(note, `${key} has no note in the Grade-7 bundle`).toBeTruthy()
    expect(isReaderNote(note.blocks)).toBe(false)
  })

  it('finds a guide by the note\'s seedKey', () => {
    expect(guideKeyForTopic({ seedKey: 'g7sci_ss_1_1' })).toBe('g7sci_ss_1_1')
    expect(guideKeyIsKnown('g7sci_ss_1_1')).toBe(true)
  })

  it('has nothing for a note with no guide, or no seedKey', () => {
    expect(guideKeyForTopic({ seedKey: 'no_such_note' })).toBe('')
    expect(guideKeyForTopic({})).toBe('')
    expect(guideKeyForTopic(null)).toBe('')
    expect(guideKeyIsKnown('no_such_note')).toBe(false)
    expect(guideKeyIsKnown(undefined)).toBe(false)
  })
})

describe('held topics on the teacher page', () => {
  const heldKeys = [...HELD_KEYS]

  it('data/heldNotes.json is the bundle\'s copy of every held note (npm run sync:held-guide-notes)', () => {
    expect(heldNotes).toEqual(heldNotesFromBundle(seed, HELD_KEYS))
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
    const grades = new Set(heldKeys.map((k) => String(noteByKey.get(k).grade)))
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

  it('finds nothing wrong with a whole guide', () => {
    for (const note of seed.notes) expect(validateGuide(madeUpGuide(note, seed), note.seedKey)).toEqual([])
  })

  it('works out the teaching time', () => {
    expect(guideTiming(madeUpGuide(noteByKey.get('g7sci_ss_1_1'), seed))).toEqual({ periods: 3, minutes: 40 })
  })
})
