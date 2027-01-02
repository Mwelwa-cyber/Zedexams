import { describe, expect, it } from 'vitest'
import { giftRows } from './giftCore'

const line = (person, meter, tool) => giftRows(person, meter).find((r) => r.tool === tool).line

describe('giftRows', () => {
  it('says what the plan gives and what was used', () => {
    const pro = { role: 'teacher', teacherPlan: 'pro' }
    expect(giftRows(pro, null).map((r) => r.name)).toEqual(['Lesson plans', 'Schemes of work', 'Assessment papers', 'SBA tasks'])
    expect(line(pro, { counters: { scheme_of_work: 3 } }, 'scheme_of_work')).toBe('6 a month on Pro, 3 used')
    expect(line(pro, null, 'sba_task')).toBe('15 a month on Pro, none used')
  })

  it('does not say "none used" when the counts could not be read', () => {
    expect(line({ role: 'teacher', teacherPlan: 'pro' }, undefined, 'lesson_plan')).toBe('40 a month on Pro')
  })

  it('reads on Free and the Free starter, and names a gift still waiting', () => {
    expect(line({ role: 'teacher' }, null, 'assessment')).toBe('None on Free')
    const starter = { role: 'teacher', teacherPlan: 'trial', teacherTrialKind: 'papers' }
    expect(line(starter, { counters: { lesson_plan: 1 } }, 'lesson_plan')).toBe('2 in Free starter, 1 used')
    expect(line({ role: 'teacher', teacherGifts: { left: { assessment: 2 } } }, null, 'assessment')).toBe('None on Free, 2 gifted and not used')
  })
})
