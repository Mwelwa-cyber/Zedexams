/**
 * A plan chosen while signed out opens once the new account reaches its own
 * landing page, once only, and only for the kind of account it is sold to.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

let auth
vi.mock('../contexts/AuthContext', () => ({ useAuth: () => auth }))

import SignupPlanReturn from './SignupPlanReturn'
import { readReturnTo, rememberReturnTo } from '../utils/returnTo'
import { readSignupPlan, rememberSignupPlan, SIGNUP_PLAN_TTL_MS } from '../utils/signupPlan'

function Where() {
  const l = useLocation()
  return <p data-testid="at">{l.pathname} {l.state?.planId || '-'}</p>
}
const open = (path) => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <SignupPlanReturn />
      <Routes><Route path="*" element={<Where />} /></Routes>
    </MemoryRouter>,
  )
  return screen.getByTestId('at').textContent
}
const learner = { currentUser: { uid: 'u' }, userProfile: { role: 'learner', grade: 7 }, isTeacher: false }
const teacher = { currentUser: { uid: 't' }, userProfile: { role: 'teacher' }, isTeacher: true }

beforeEach(() => { localStorage.clear() })

describe('SignupPlanReturn', () => {
  it('opens a learner plan from Home, once', () => {
    auth = learner
    rememberSignupPlan({ role: 'learner', planId: 'weekly' })
    expect(open('/dashboard')).toBe('/my-subscription weekly')
    expect(readSignupPlan()).toBeNull()
  })

  it('opens the K50 plan chosen on the Grade 7 page', () => {
    auth = learner
    rememberSignupPlan({ role: 'learner', planId: 'monthly' })
    expect(open('/dashboard')).toBe('/my-subscription monthly')
  })

  it('opens a teacher plan from the teacher home', () => {
    auth = teacher
    rememberSignupPlan({ role: 'teacher', planId: 'max_yearly' })
    expect(open('/teacher')).toBe('/teacher/subscription max_yearly')
  })

  it('waits for the email to be verified and the grade to be set', () => {
    rememberSignupPlan({ role: 'learner', planId: 'weekly' })
    auth = { ...learner, needsEmailVerification: true }
    expect(open('/dashboard')).toBe('/dashboard -')
    document.body.innerHTML = ''
    auth = { ...learner, userProfile: { role: 'learner' } }
    expect(open('/dashboard')).toBe('/dashboard -')
    expect(readSignupPlan()).toEqual({ role: 'learner', planId: 'weekly' })
  })

  it('forgets a paid plan when a free one is chosen after it', () => {
    rememberSignupPlan({ role: 'learner', planId: 'weekly' })
    rememberSignupPlan({ role: 'learner', planId: null })
    expect(readSignupPlan()).toBeNull()
  })

  it('drops a plan for the other kind of account, and an old one', () => {
    auth = learner
    rememberSignupPlan({ role: 'teacher', planId: 'pro_monthly' })
    expect(open('/dashboard')).toBe('/dashboard -')
    expect(readSignupPlan()).toBeNull()
    rememberSignupPlan({ role: 'learner', planId: 'weekly' }, Date.now() - SIGNUP_PLAN_TTL_MS)
    expect(readSignupPlan()).toBeNull()
  })
})

describe('SignupPlanReturn — an account that already has it', () => {
  const later = new Date(Date.now() + 86_400_000).toISOString()
  const as = (who, extra) => ({ ...who, userProfile: { ...who.userProfile, ...extra } })
  const paid = (plan) => ({ subscriptionStatus: 'active', subscriptionPlan: plan, subscriptionExpiry: later })

  it('takes a Premium learner to the page, not to the checkout', () => {
    auth = as(learner, paid('monthly'))
    rememberSignupPlan({ role: 'learner', planId: 'weekly' })
    rememberReturnTo('/papers/p1/quiz')
    expect(open('/dashboard')).toBe('/papers/p1/quiz -')
    expect(readSignupPlan()).toBeNull()
  })

  it('does the same on a free trial, unless there is only the plan', () => {
    auth = as(learner, { learnerTrialEndsAt: later })
    rememberSignupPlan({ role: 'learner', planId: 'weekly' })
    rememberReturnTo('/papers/p1/quiz')
    expect(open('/dashboard')).toBe('/papers/p1/quiz -')
    document.body.innerHTML = ''
    rememberSignupPlan({ role: 'learner', planId: 'weekly' })
    expect(open('/dashboard')).toBe('/my-subscription weekly')
  })

  it.each([
    ['max_monthly', 'pro_monthly', '/teacher -'],
    ['pro_monthly', 'pro_yearly', '/teacher -'],
    ['pro_monthly', 'max_monthly', '/teacher/subscription max_monthly'],
  ])('a teacher on %s who chose %s ends on %s', (has, chose, where) => {
    auth = as(teacher, paid(has))
    rememberSignupPlan({ role: 'teacher', planId: chose })
    expect(open('/teacher')).toBe(where)
  })
})

describe('SignupPlanReturn — the page they were on', () => {
  it('opens it once they are home, once', () => {
    auth = learner
    rememberReturnTo('/papers/p1')
    expect(open('/dashboard')).toBe('/papers/p1 -')
    expect(readReturnTo()).toBeNull()
  })

  it('waits for the email check and the set-up', () => {
    rememberReturnTo('/papers/p1')
    auth = { ...learner, needsEmailVerification: true }
    expect(open('/dashboard')).toBe('/dashboard -')
    document.body.innerHTML = ''
    auth = { ...learner, userProfile: { role: 'learner' } }
    expect(open('/dashboard')).toBe('/dashboard -')
    expect(readReturnTo()).toBe('/papers/p1')
  })

  it('opens a chosen plan first and the page the next time they are home', () => {
    auth = learner
    rememberSignupPlan({ role: 'learner', planId: 'weekly' })
    rememberReturnTo('/papers/p1')
    expect(open('/dashboard')).toBe('/my-subscription weekly')
    document.body.innerHTML = ''
    expect(open('/dashboard')).toBe('/papers/p1 -')
  })

  it('drops a page this kind of account cannot open', () => {
    auth = teacher
    rememberReturnTo('/notes/n1')
    expect(open('/teacher')).toBe('/teacher -')
    expect(readReturnTo()).toBeNull()
  })
})
