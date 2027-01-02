import { describe, it, expect } from 'vitest'
import { describeStudioAllowance } from './studioAllowance'

// The always-on line above each studio: the plan, today's generations
// against the daily cap, and this studio's monthly allowance.

const pro = {
  plan: 'pro',
  planLabel: 'Pro',
  used: { schemes: 4 },
  caps: { schemes: 6 },
  daily: 10,
  today: 3,
  credits: 0,
}

describe('describeStudioAllowance', () => {
  it('states the plan, today against the daily cap, and the monthly allowance', () => {
    const line = describeStudioAllowance(pro, { feature: 'schemes', label: 'schemes of work', resetClock: '02:00' })
    expect(line.planLabel).toBe('Pro plan')
    expect(line.dailyText).toBe('Made with AI today: 3 of 10 (the next day starts at 02:00)')
    expect(line.monthText).toBe('Schemes of work this month: 4 of 6')
    expect(line.dailyFull).toBe(false)
    expect(line.monthFull).toBe(false)
    expect(line.creditText).toBeNull()
  })

  it('names gifted papers, on a plan that makes none of its own too', () => {
    const on = { feature: 'schemes', label: 'schemes of work' }
    expect(describeStudioAllowance({ ...pro, gifts: { schemes: 3 } }, on).giftText).toBe('3 gifted and ready')
    expect(describeStudioAllowance({ ...pro, gifts: { plans: 3 } }, on).giftText).toBeNull()
    const free = { ...pro, plan: 'free', planLabel: 'Free', caps: { schemes: 0 }, gifts: { schemes: 2 } }
    expect(describeStudioAllowance(free, on)).toMatchObject({ planLabel: 'Free plan', monthText: 'Schemes of work', giftText: '2 gifted and ready' })
  })

  it('flags a full daily cap and a full monthly allowance', () => {
    const line = describeStudioAllowance({ ...pro, today: 10, used: { schemes: 6 } }, { feature: 'schemes', label: 'schemes of work' })
    expect(line.dailyFull).toBe(true)
    expect(line.monthFull).toBe(true)
  })

  it('shows Max monthly use without a cap, like the dashboard meter', () => {
    const line = describeStudioAllowance({ ...pro, plan: 'max', planLabel: 'Max', caps: { schemes: 200 }, daily: 30 }, { feature: 'schemes', label: 'schemes of work' })
    expect(line.monthText).toBe('Schemes of work this month: 4 used')
    expect(line.monthFull).toBe(false)
    expect(line.dailyText).toBe('Made with AI today: 3 of 30')
  })

  it('mentions banked extra generations', () => {
    expect(describeStudioAllowance({ ...pro, credits: 2 }, { feature: 'schemes' }).creditText).toBe('2 extra documents ready')
    expect(describeStudioAllowance({ ...pro, credits: 1 }, { feature: 'schemes' }).creditText).toBe('1 extra document ready')
  })

  it('counts the Free starter in total, with no day and no month', () => {
    const line = describeStudioAllowance({ plan: 'trial', planLabel: 'Free starter', total: true, daily: null, today: 1, used: { plans: 2 }, caps: { plans: 2 } }, { feature: 'plans', label: 'lesson plans', resetClock: '02:00' })
    expect(line).toMatchObject({ planLabel: 'Free starter', dailyText: null, dailyFull: false, monthText: 'Lesson plans: 2 of 2', monthFull: true })
  })

  it('tells a Free teacher before Generate that making one needs a plan', () => {
    const line = describeStudioAllowance({ plan: 'free', planLabel: 'Free', daily: 0, used: {}, caps: { plans: 0 } }, { feature: 'plans', label: 'lesson plans' })
    expect(line).toMatchObject({ planLabel: 'Free plan', dailyText: null, monthText: 'Making new lesson plans with AI needs a plan. Everything you made stays open.' })
  })

  it('renders nothing while loading, for admins, for unknown studios and for studios not on the plan', () => {
    expect(describeStudioAllowance(null, { feature: 'schemes' })).toBeNull()
    expect(describeStudioAllowance({ ...pro, planLabel: 'Admin' }, { feature: 'schemes' })).toBeNull()
    expect(describeStudioAllowance(pro, { feature: null })).toBeNull()
    expect(describeStudioAllowance({ ...pro, caps: { schemes: 0 } }, { feature: 'schemes' })).toBeNull()
  })
})
