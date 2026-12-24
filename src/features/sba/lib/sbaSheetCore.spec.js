import { describe, it, expect } from 'vitest'
import { buildSheetList, draftHoldsDocument } from './sbaSheetCore'
import { sbaTrackerDescriptor } from '../../../hooks/draft/descriptors/handBuilt'

const header = { className: '5C', year: '2026', curriculum: 'cbc', subject: 'science', grade: 'G5' }
const draft = (draftId, payload) => ({
  studioId: 'sba_tracker', draftId, payload: { schemaVersion: 1, savedAt: Date.now(), header, ...payload },
})
const doc = (id, pupils, over = {}) => ({ id, createdAt: 1, output: { header: { ...header, ...over }, pupils } })
const list = (drafts, documents) => buildSheetList({ studioId: 'sba_tracker', descriptor: sbaTrackerDescriptor, drafts, documents })

describe('buildSheetList', () => {
  it('lists a sheet once when its draft was stored before its library copy had an id', () => {
    const [sheet, ...rest] = list(
      [draft('sba_tracker-cbc-science-G5@a1', { pupils: [{ name: 'Mwansa', marks: { t1: '8', t2: 5 } }] })],
      [doc('g1', [{ name: 'Mwansa', marks: { t1: 8 } }])],
    )
    expect(rest).toEqual([])
    expect(sheet).toMatchObject({ sheetId: 'a1', className: '5C', generationId: 'g1', document: { id: 'g1' } })
  })

  it('lists both when the library copy has a mark the draft does not', () => {
    expect(list(
      [draft('sba_tracker-cbc-science-G5@a1', { pupils: [{ name: 'Mwansa', marks: {} }] })],
      [doc('g1', [{ name: 'Mwansa', marks: { t1: 8 } }])],
    )).toHaveLength(2)
  })

  it('keeps sheets of other classes and years apart, and every old sheet', () => {
    const pupils = [{ name: 'Mwansa', marks: {} }]
    const rows = list(
      [draft('sba_tracker-cbc-science-G5', { pupils })],
      [doc('g1', pupils, { className: '5A' }), doc('g2', pupils, { year: '2025' }), doc('g3', pupils, { className: '' })],
    )
    expect(rows).toHaveLength(4)
    expect(rows.map((r) => r.document?.id).filter(Boolean).sort()).toEqual(['g1', 'g2', 'g3'])
  })

  it('compares a year plan by its ticks', () => {
    const output = { header, statuses: { a: 'marked' } }
    expect(draftHoldsDocument({ header, statuses: { a: 'marked', b: 'planned' } }, output)).toBe(true)
    expect(draftHoldsDocument({ header, statuses: { a: 'planned' } }, output)).toBe(false)
  })
})
