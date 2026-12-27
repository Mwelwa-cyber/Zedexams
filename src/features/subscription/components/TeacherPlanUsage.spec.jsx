import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'

const usage = vi.hoisted(() => ({ value: null }))
vi.mock('../../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 't1' } }) }))
vi.mock('../../../hooks/useTeacherUsage', () => ({
  useTeacherUsage: () => usage.value,
  TOOL_TO_FEATURE: { lesson_plan: 'plans', worksheet: 'worksheets', scheme_of_work: 'schemes', assessment: 'assessments' },
  FEATURE_LABELS: { plans: 'lesson plans', worksheets: 'worksheets', schemes: 'schemes of work', assessments: 'assessment papers' },
}))

import TeacherPlanUsage from './TeacherPlanUsage'

const DATA = {
  plan: 'pro', daily: 10, today: 1, credits: 0,
  used: { plans: 1, worksheets: 0, schemes: 0, assessments: 0 },
  caps: { plans: 2, worksheets: 4, schemes: 2, assessments: 0 },
}

describe('TeacherPlanUsage', () => {
  beforeEach(() => { usage.value = { loading: false, data: DATA, error: null } })

  it('lists the open tools with what was made against the limit', () => {
    render(<TeacherPlanUsage />)
    expect(screen.getByText('Lesson plans').parentElement).toHaveTextContent('1 of 2')
    expect(screen.getByText('Assessment papers').parentElement).toHaveTextContent('Not on this plan')
    expect(screen.queryByText('Worksheets')).toBeNull()
    expect(screen.getByText(/Monthly counts start again on 1 /)).toBeInTheDocument()
  })

  it('counts the Free starter in total: no month, no day', () => {
    usage.value = { loading: false, error: null, data: { ...DATA, plan: 'trial', total: true, daily: null, used: { plans: 2, schemes: 0, assessments: 1 }, caps: { plans: 2, schemes: 1, assessments: 1 } } }
    const { container } = render(<TeacherPlanUsage />)
    expect(screen.getByText('Made from your Free starter')).toBeInTheDocument()
    expect(screen.getByText('Schemes of work').parentElement).toHaveTextContent('0 of 1')
    expect(container).not.toHaveTextContent(/today|this month|start again/)
  })

  it('tells a Free teacher that making more needs a plan', () => {
    usage.value = { loading: false, error: null, data: { ...DATA, plan: 'free', daily: 0, used: { plans: 1 }, caps: {} } }
    render(<TeacherPlanUsage />)
    expect(screen.getByText('Lesson plans').parentElement).toHaveTextContent('1 made')
    expect(screen.getByText(/needs a plan/)).toBeInTheDocument()
    expect(screen.queryByText('All studios, today')).toBeNull()
  })

  it('never says "6 of 2" after a bigger plan ended', () => {
    usage.value = { loading: false, error: null, data: { ...DATA, used: { ...DATA.used, plans: 6 } } }
    render(<TeacherPlanUsage />)
    expect(screen.getByText('Lesson plans').parentElement).toHaveTextContent('6 made, limit 2')
  })

  it('prints no numbers while loading or after a failed read', () => {
    usage.value = { loading: true, data: null, error: null }
    const { rerender } = render(<TeacherPlanUsage />)
    expect(screen.getByRole('status')).toHaveTextContent('Loading your counts')
    usage.value = { loading: false, data: null, error: new Error('offline') }
    rerender(<TeacherPlanUsage />)
    expect(screen.getByRole('status')).toHaveTextContent('We could not load your counts')
    expect(screen.queryByText(/ of /)).toBeNull()
  })
})
