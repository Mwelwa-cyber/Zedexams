/**
 * The circles survive a save. `normalizeQuestionPayload` builds the stored
 * document from a fixed list of fields under a `.strict()` schema, so a field it
 * does not know is silently dropped on the next editor autosave — which would
 * turn every tick-page question back into a bare A/B/C/D list with no page.
 */
import { describe, it, expect } from 'vitest'
import { normalizeQuestionPayload } from './questionWritePayload.js'
import { coerceQuestion } from '../editor/schema/question.js'
import { buildTickPageQuestion } from './tickPageCore.js'

const draft = () => buildTickPageQuestion({
  number: 8,
  imageUrl: 'https://example.com/p4.jpg',
  page: 4,
  zones: [{ x: 0.68, y: 0.2 }, { x: 0.83, y: 0.2 }, { x: 0.68, y: 0.38 }, { x: 0.83, y: 0.38 }],
  correctIndex: 1,
})

describe('tickPage through the write path', () => {
  it('is kept, with the key still an ordinary MCQ index', async () => {
    const out = await normalizeQuestionPayload(draft(), 1)
    expect(out.tickPage.zones).toHaveLength(4)
    expect(out.tickPage.imageUrl).toBe('https://example.com/p4.jpg')
    expect(out.correctAnswer).toBe(1)
    expect(out.options).toEqual(['A', 'B', 'C', 'D'])
  })

  it('survives read → editor → save unchanged', async () => {
    const first = await normalizeQuestionPayload(draft(), 1)
    const reread = coerceQuestion({ id: 'q8', ...first })
    const second = await normalizeQuestionPayload(reread, 1)
    expect(second.tickPage).toEqual(first.tickPage)
  })

  it('keeps a small box and its size through the strict schema', async () => {
    const q = buildTickPageQuestion({
      number: 1, imageUrl: 'https://example.com/p2.jpg', page: 2, zoneSize: 0.02, zoneShape: 'box',
      zones: [{ x: 0.1, y: 0.2 }, { x: 0.1, y: 0.25 }, { x: 0.1, y: 0.3 }, { x: 0.1, y: 0.35 }],
      correctIndex: 3,
    })
    const first = await normalizeQuestionPayload(q, 1)
    expect(first.tickPage.zoneShape).toBe('box')
    expect(first.tickPage.zoneSize).toBe(0.02)
    const second = await normalizeQuestionPayload(coerceQuestion({ id: 'q1', ...first }), 1)
    expect(second.tickPage).toEqual(first.tickPage)
  })

  it('is absent on an ordinary question', async () => {
    const out = await normalizeQuestionPayload(
      { type: 'mcq', text: 'x', options: ['a', 'b'], correctAnswer: 0, marks: 1 }, 1)
    expect('tickPage' in out).toBe(false)
  })

  it('a corrupt tickPage is dropped, not written', async () => {
    const out = await normalizeQuestionPayload({ ...draft(), tickPage: { imageUrl: '', zones: [] } }, 1)
    expect('tickPage' in out).toBe(false)
  })
})
