import { describe, it, expect, beforeEach, vi } from 'vitest'
import { renderHook, act } from '@testing-library/react'

// useGenerationGate is the client pre-flight in front of every studio's
// Generate button. It reads caps through useTeacherUsage + TOOL_TO_FEATURE,
// so a tool key missing from TOOL_TO_FEATURE silently resolves to cap 0 and
// paywalls teachers whose plan actually funds the tool — that exact bug
// shipped for the (now retired) full_lesson studio. This spec runs the REAL useTeacherUsage +
// teacherPlans catalogue (only firebase/auth/paywall are mocked) so every
// studio tool key is exercised end-to-end against the live plan limits.

const onSnapshot = vi.fn()
vi.mock('../firebase/config', () => ({ db: {} }))
vi.mock('firebase/firestore', () => ({
  doc: (_db, path) => ({ path }),
  onSnapshot: (...args) => onSnapshot(...args),
}))
vi.mock('../contexts/AuthContext', () => ({ useAuth: vi.fn() }))
vi.mock('../engines/payment-engine/paywall', () => ({ paywall: { show: vi.fn() } }))

import { useAuth } from '../contexts/AuthContext'
import { paywall } from '../engines/payment-engine/paywall'
import { useGenerationGate, quotaPaywallFromDetails } from './useGenerationGate.js'

// Every tool key a live studio actually passes to ensureCanGenerate —
// grep-verified against src/components/teacher. A new studio's key belongs
// here the day it ships.
const STUDIO_TOOL_KEYS = [
  'lesson_plan',
  'worksheet',
  'flashcards',
  'notes',
  'homework',
  'rubric',
  'scheme_of_work',
  'assessment',
  'exam_paper',
  'sba_task',
]

// Today's UTC day key, matching useTeacherUsage's yyyymmdd().
function todayKey(d = new Date()) {
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}${m}${day}`
}

let nextCb
beforeEach(() => {
  onSnapshot.mockReset()
  paywall.show.mockClear()
  nextCb = null
  onSnapshot.mockImplementation((_ref, onNext) => {
    nextCb = onNext
    return vi.fn()
  })
})

const snap = (data) => ({ exists: () => data !== null, data: () => data })

function mountGate(profile, meterDoc) {
  useAuth.mockReturnValue({ userProfile: profile })
  const rendered = renderHook(() => useGenerationGate('t1'))
  if (meterDoc !== undefined) act(() => nextCb(snap(meterDoc)))
  return rendered
}

describe('useGenerationGate', () => {
  it.each(['pro', 'max'])(
    'lets a fresh %s teacher generate on every studio tool — no false paywall',
    (plan) => {
      const { result } = mountGate({ teacherPlan: plan }, { counters: {} })
      for (const tool of STUDIO_TOOL_KEYS) {
        expect(result.current.ensureCanGenerate(tool), `${plan}/${tool}`).toBe(true)
      }
      expect(paywall.show).not.toHaveBeenCalled()
    }
  )

  it('shows feature-locked for a Free teacher on a 0-cap studio', () => {
    // Notes stays a 0-cap studio on Free (worksheets gained a free-preview
    // allowance in the dashboard redesign, so they no longer lock here).
    const { result } = mountGate({ teacherPlan: 'free' }, { counters: {} })
    expect(result.current.ensureCanGenerate('notes')).toBe(false)
    expect(paywall.show).toHaveBeenCalledWith(
      'feature-locked',
      expect.objectContaining({ feature: 'Teacher notes', tool: 'notes' })
    )
  })

  it('asks a Free teacher for a plan on every studio, and offers the starter if they can take it', () => {
    // Has paid before, so there is no starter to offer.
    const plain = mountGate({ role: 'teacher', teacherPlanActivatedAt: new Date('2026-01-01') }, { counters: {} })
    expect(plain.result.current.ensureCanGenerate('lesson_plan')).toBe(false)
    expect(paywall.show).toHaveBeenLastCalledWith('feature-locked', expect.objectContaining({ tool: 'lesson_plan', plan: 'free', starterOffered: false }))
    const offered = mountGate({ role: 'teacher' }, { counters: {} })
    expect(offered.result.current.ensureCanGenerate('lesson_plan')).toBe(false)
    expect(paywall.show).toHaveBeenLastCalledWith('feature-locked', expect.objectContaining({ starterOffered: true }))
  })

  it('lets the Free starter make its papers with no daily limit, then stops each at its count', () => {
    const starter = { role: 'teacher', teacherPlan: 'trial', teacherTrialKind: 'papers', teacherTrialEndsAt: null }
    const { result } = mountGate(starter, { counters: { lesson_plan: 2 }, daily: { date: todayKey(), count: 50 } })
    expect(result.current.ensureCanGenerate('scheme_of_work')).toBe(true)
    expect(result.current.ensureCanGenerate('assessment')).toBe(true)
    expect(paywall.show).not.toHaveBeenCalled()
    expect(result.current.ensureCanGenerate('lesson_plan')).toBe(false)
    expect(paywall.show).toHaveBeenLastCalledWith('monthly-limit', expect.objectContaining({ plan: 'trial', total: true, used: 2, limit: 2, upgradeTo: 'pro', upgradeLimit: 40 }))
    expect(result.current.ensureCanGenerate('worksheet')).toBe(false)
    expect(paywall.show).toHaveBeenLastCalledWith('feature-locked', expect.objectContaining({ tool: 'worksheet' }))
  })

  it('lets a Free teacher make an AI test paper only with a top-up credit', () => {
    const without = mountGate({ teacherPlan: 'free' }, { counters: {} })
    expect(without.result.current.ensureCanGenerate('assessment')).toBe(false)
    const withCredit = mountGate({ teacherPlan: 'free', generationCredits: 1 }, { counters: {} })
    expect(withCredit.result.current.ensureCanGenerate('assessment')).toBe(true)
  })

  it('shows monthly-limit when a Pro teacher exhausts a funded studio', () => {
    const { result } = mountGate(
      { teacherPlan: 'pro' },
      { counters: { worksheet: 25 } } // pro worksheet cap
    )
    expect(result.current.ensureCanGenerate('worksheet')).toBe(false)
    expect(paywall.show).toHaveBeenCalledWith(
      'monthly-limit',
      expect.objectContaining({ feature: 'worksheets', tool: 'worksheet' })
    )
  })

  it('routes a Pro teacher who exhausted the Exam Paper taster to the Max paywall', () => {
    // Exam Paper stays the Max-anchor (MAX_ONLY_TOOLS): Pro's single taster
    // spent → the Max-feature paywall, not the generic monthly-limit copy.
    const { result } = mountGate(
      { teacherPlan: 'pro' },
      { counters: { exam_paper: 1 } } // pro exam-paper taster spent
    )
    expect(result.current.ensureCanGenerate('exam_paper')).toBe(false)
    expect(paywall.show).toHaveBeenCalledWith(
      'max-feature',
      expect.objectContaining({ feature: 'Exam papers', tool: 'exam_paper' })
    )
  })

  it('routes a Pro teacher who used all 3 Test Papers to the monthly-limit paywall', () => {
    // Test Papers are an allowance-based entitlement now (not Max-only), so
    // exhausting the Pro allowance shows the ordinary monthly-limit paywall.
    const { result } = mountGate(
      { teacherPlan: 'pro' },
      { counters: { assessment: 3 } } // pro complete-paper allowance spent
    )
    expect(result.current.ensureCanGenerate('assessment')).toBe(false)
    expect(paywall.show).toHaveBeenCalledWith(
      'monthly-limit',
      expect.objectContaining({ feature: 'assessment papers', tool: 'assessment' })
    )
  })

  it('shows plain monthly-limit for a Max teacher at the assessment cap', () => {
    const { result } = mountGate(
      { teacherPlan: 'max' },
      { counters: { assessment: 200 } }
    )
    expect(result.current.ensureCanGenerate('assessment')).toBe(false)
    expect(paywall.show).toHaveBeenCalledWith(
      'monthly-limit',
      expect.objectContaining({ feature: 'assessment papers' })
    )
  })

  it('shows daily-cap when the rolling daily total is exhausted', () => {
    const { result } = mountGate(
      { teacherPlan: 'pro' },
      { counters: {}, daily: { date: todayKey(), count: 10 } } // pro daily cap
    )
    expect(result.current.ensureCanGenerate('worksheet')).toBe(false)
    expect(paywall.show).toHaveBeenCalledWith(
      'daily-cap',
      expect.objectContaining({ feature: 'worksheets', tool: 'worksheet' })
    )
  })

  it('lets a purchased top-up credit through any block, no paywall', () => {
    const { result } = mountGate(
      { teacherPlan: 'pro', generationCredits: 1 },
      { counters: { worksheet: 25 } }
    )
    expect(result.current.ensureCanGenerate('worksheet')).toBe(true)
    expect(paywall.show).not.toHaveBeenCalled()
  })

  it('falls through to the server gate while the meter has not loaded', () => {
    const { result } = mountGate({ teacherPlan: 'free' }) // no snapshot driven
    expect(result.current.ensureCanGenerate('worksheet')).toBe(true)
    expect(paywall.show).not.toHaveBeenCalled()
  })

  it('never meters admins', () => {
    const { result } = mountGate({ role: 'admin' }, { counters: { worksheet: 999 } })
    for (const tool of STUDIO_TOOL_KEYS) {
      expect(result.current.ensureCanGenerate(tool)).toBe(true)
    }
    expect(paywall.show).not.toHaveBeenCalled()
  })
})

// What the paywall is told when a limit stops a teacher: the limit, the use,
// and a plan to suggest ONLY when it raises that limit.
describe('useGenerationGate — limit facts for the pop-up', () => {
  it('a Pro teacher at the schemes cap is pointed at Max, with the numbers', () => {
    const { result } = mountGate({ teacherPlan: 'pro' }, { counters: { scheme_of_work: 6 } })
    expect(result.current.ensureCanGenerate('scheme_of_work')).toBe(false)
    expect(paywall.show).toHaveBeenCalledWith('monthly-limit', expect.objectContaining({
      tool: 'scheme_of_work', plan: 'pro', planLabel: 'Pro', kind: 'monthly',
      used: 6, limit: 6, upgradeTo: 'max', upgradeLimit: 200,
    }))
  })

  it('a Max teacher at a cap is not offered an upgrade', () => {
    const { result } = mountGate({ teacherPlan: 'max' }, { counters: { assessment: 200 } })
    expect(result.current.ensureCanGenerate('assessment')).toBe(false)
    expect(paywall.show).toHaveBeenCalledWith('monthly-limit', expect.objectContaining({
      plan: 'max', upgradeTo: null, upgradeLimit: null,
    }))
  })

  it('the daily cap carries today, the cap and when it starts again', () => {
    const { result } = mountGate(
      { teacherPlan: 'pro' },
      { counters: {}, daily: { date: todayKey(), count: 10 } }
    )
    expect(result.current.ensureCanGenerate('worksheet')).toBe(false)
    const ctx = paywall.show.mock.calls[0][1]
    expect(ctx).toMatchObject({ kind: 'daily', used: 10, limit: 10, upgradeTo: 'max', upgradeLimit: 30 })
    expect(ctx.resetsAt).toBeGreaterThan(Date.now())
  })
})

describe('quotaPaywallFromDetails — the server refusal reads like the client one', () => {
  it('maps a server monthly refusal to the same context', () => {
    const shown = quotaPaywallFromDetails(
      { reason: 'monthly-limit', tool: 'scheme_of_work', plan: 'pro', used: 6, limit: 6, upgradeTo: 'max', resetsAt: '2027-01-01T00:00:00.000Z' },
      'schemes of work'
    )
    expect(shown.reason).toBe('monthly-limit')
    expect(shown.ctx).toMatchObject({ plan: 'pro', planLabel: 'Pro', used: 6, limit: 6, upgradeTo: 'max', upgradeLimit: 200 })
  })

  it('keeps a server "no upgrade" answer', () => {
    const shown = quotaPaywallFromDetails({ reason: 'daily-cap', tool: 'worksheet', plan: 'max', used: 30, limit: 30, upgradeTo: null }, 'worksheets')
    expect(shown.ctx.upgradeTo).toBeNull()
  })

  it('maps max-only to the Max paywall and ignores other errors', () => {
    expect(quotaPaywallFromDetails({ reason: 'max-only', tool: 'exam_paper', plan: 'pro', used: 1, limit: 1, upgradeTo: 'max' }, 'exam papers').reason).toBe('max-feature')
    expect(quotaPaywallFromDetails({ reason: 'something-else' }, 'x')).toBeNull()
    expect(quotaPaywallFromDetails(null, 'x')).toBeNull()
  })
})

