import { describe, it, expect } from 'vitest'
import {
  buildSchemePickerOptions, formatSavedStamp, schemePeriodsPerWeek, schemeSavedMs,
} from './schemePicker'

const at = (iso) => ({ toDate: () => new Date(iso) })
const title = (g) => {
  const out = g.output || {}
  return `${out.header?.class || g.inputs?.grade || ''} ${out.header?.subject || g.inputs?.subject || ''} — Term ${out.header?.term || g.inputs?.term || ''} Scheme of Work`.trim()
}
const scheme = (id, { grade, subject, term = 1, createdAt, updatedAt, header = {} }) => ({
  id,
  tool: 'scheme_of_work',
  inputs: { grade, subject, term },
  output: { header: { class: grade, subject: header.subject ?? subject, term, ...header }, weeks: [] },
  createdAt,
  updatedAt,
})

const SCHEMES = [
  scheme('g4-sci-old', { grade: 'G4', subject: 'Integrated Science', createdAt: at('2026-12-20T08:05:00') }),
  scheme('g3-maths', { grade: 'G3', subject: 'Mathematics', createdAt: at('2026-12-19T10:00:00') }),
  scheme('g4-sci-new', { grade: 'G4', subject: 'integrated_science', createdAt: at('2026-12-20T09:41:00'), header: { subject: 'Integrated Science' } }),
  scheme('g5-maths', { grade: 'G5', subject: 'Mathematics', createdAt: at('2026-12-18T07:00:00') }),
]

describe('buildSchemePickerOptions', () => {
  it('shows only the chosen grade + subject, matching "Science" and "Integrated Science"', () => {
    const r = buildSchemePickerOptions(SCHEMES, { grade: 'G4', subject: 'science', titleFor: title })
    expect(r.options.map((o) => o.id)).toEqual(['g4-sci-new', 'g4-sci-old'])
    expect(r.filtering).toBe(true)
    expect(r.matchCount).toBe(2)
    expect(r.totalCount).toBe(4)
  })

  it('lists newest first with the saved date and 24-hour time in each label', () => {
    const r = buildSchemePickerOptions(SCHEMES, { grade: 'Grade 4', subject: 'Integrated Science', titleFor: title })
    expect(r.options[0].label).toBe('G4 Integrated Science — Term 1 Scheme of Work · 20 Dec, 09:41')
    expect(r.options[1].label).toBe('G4 Integrated Science — Term 1 Scheme of Work · 20 Dec, 08:05')
  })

  it('numbers labels that still collide', () => {
    const same = [
      scheme('a', { grade: 'G4', subject: 'Mathematics', createdAt: at('2026-12-20T08:05:10') }),
      scheme('b', { grade: 'G4', subject: 'Mathematics', createdAt: at('2026-12-20T08:05:40') }),
    ]
    const labels = buildSchemePickerOptions(same, { titleFor: title }).options.map((o) => o.label)
    expect(labels).toEqual([
      'G4 Mathematics — Term 1 Scheme of Work · 20 Dec, 08:05',
      'G4 Mathematics — Term 1 Scheme of Work · 20 Dec, 08:05 (2)',
    ])
  })

  it('shows every scheme when asked, or when none match the class', () => {
    const all = buildSchemePickerOptions(SCHEMES, { grade: 'G4', subject: 'science', showAll: true, titleFor: title })
    expect(all.options).toHaveLength(4)
    expect(all.filtering).toBe(false)
    const none = buildSchemePickerOptions(SCHEMES, { grade: 'G7', subject: 'English', titleFor: title })
    expect(none.options).toHaveLength(4)
    expect(none.noMatches).toBe(true)
    expect(none.filtering).toBe(false)
  })

  it('filters by grade alone when no subject is chosen, and keeps the current pick visible', () => {
    const r = buildSchemePickerOptions(SCHEMES, { grade: 'G5', selectedId: 'g3-maths', titleFor: title })
    expect(r.options.map((o) => o.id)).toEqual(['g3-maths', 'g5-maths'])
    expect(r.matchCount).toBe(1)
  })

  it('does not filter when no class is chosen', () => {
    const r = buildSchemePickerOptions(SCHEMES, { titleFor: title })
    expect(r.options).toHaveLength(4)
    expect(r.filtering).toBe(false)
    expect(r.noMatches).toBe(false)
  })
})

describe('schemePicker helpers', () => {
  it('formats a 24-hour stamp', () => {
    expect(formatSavedStamp(new Date('2026-12-20T18:07:00').getTime())).toBe('20 Dec, 18:07')
    expect(formatSavedStamp(0)).toBe('')
  })

  it('prefers updatedAt over createdAt', () => {
    expect(schemeSavedMs({ createdAt: at('2026-12-01T00:00:00'), updatedAt: { seconds: 1800000000 } })).toBe(1800000000000)
  })

  it('reads periods per week from the scheme header or inputs', () => {
    expect(schemePeriodsPerWeek({ output: { header: { periodsPerWeek: '6 periods × 40 minutes' } } })).toBe(6)
    expect(schemePeriodsPerWeek({ inputs: { periodsPerWeek: 4 } })).toBe(4)
    expect(schemePeriodsPerWeek({ output: { header: {} } })).toBe(0)
  })
})
