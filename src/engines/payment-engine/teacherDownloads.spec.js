import { describe, it, expect, afterEach } from 'vitest'
import { canDownloadTeacherFiles, requireTeacherDownload, requirePaidTeacherAi, DOWNLOAD_PLANS } from './teacherDownloads'
import { paywall } from './paywall'

// Word and PDF downloads are for trial, Pro and Max teachers (2026-12-21).
// A Free teacher and a teacher whose plan or trial has ended get the upgrade
// pop-up instead of a file.

const NOW = new Date('2026-12-21T12:00:00Z')
const past = new Date('2026-12-01T00:00:00Z')
const future = new Date('2027-01-21T00:00:00Z')
const can = (userProfile, opts = {}) => canDownloadTeacherFiles({ userProfile, now: NOW, ...opts })

describe('canDownloadTeacherFiles', () => {
  it('allows the trial, Pro and Max plans only', () => {
    expect(DOWNLOAD_PLANS).toEqual(['trial', 'pro', 'max'])
  })

  it('refuses a Free teacher and a missing profile', () => {
    expect(can({})).toBe(false)
    expect(can({ teacherPlan: 'free' })).toBe(false)
    expect(can(null)).toBe(false)
  })

  it('the Free starter downloads the papers it makes, and nothing else', () => {
    const starter = { teacherPlan: 'trial', teacherTrialKind: 'papers', teacherTrialEndsAt: null }
    const may = (tool, extra) => canDownloadTeacherFiles({ userProfile: { ...starter, ...extra }, tool })
    for (const tool of ['lesson_plan', 'scheme_of_work', 'assessment']) {
      expect(may(tool), tool).toBe(true)
      expect(may(tool, { teacherTrialEndsAt: new Date(Date.now() + 86400000) }), tool).toBe(true)
      expect(may(tool, { teacherTrialEndsAt: new Date(Date.now() - 86400000) }), tool).toBe(false)
    }
    for (const tool of ['register', 'mark_schedule', 'zedphonics_worksheet', 'constructor', null]) expect(may(tool), String(tool)).toBe(false)
  })
  it('allows a trial until teacherTrialEndsAt, then refuses', () => {
    expect(can({ teacherPlan: 'trial', teacherTrialEndsAt: future })).toBe(true)
    expect(can({ teacherPlan: 'trial', teacherTrialEndsAt: past })).toBe(false)
  })

  it('allows Pro and Max until teacherPlanExpiresAt, then refuses', () => {
    expect(can({ teacherPlan: 'pro', teacherPlanExpiresAt: future })).toBe(true)
    expect(can({ teacherPlan: 'max', teacherPlanExpiresAt: future })).toBe(true)
    expect(can({ teacherPlan: 'pro', teacherPlanExpiresAt: past })).toBe(false)
    expect(can({ teacherPlan: 'max', teacherPlanExpiresAt: past })).toBe(false)
  })

  it('does not count old subscription flags, which are never cleared when a plan ends', () => {
    expect(can({ premium: true, subscriptionStatus: 'active', subscriptionPlan: 'pro_monthly' })).toBe(false)
  })

  it('always allows an admin', () => {
    expect(can({}, { isAdmin: true })).toBe(true)
  })
})

describe('requireTeacherDownload', () => {
  afterEach(() => paywall.hide())

  it('returns true and shows nothing for a paid teacher', () => {
    const shown = []
    const off = paywall.subscribe((s) => { if (s) shown.push(s) })
    expect(requireTeacherDownload({ userProfile: { teacherPlan: 'pro' }, tool: 'worksheet' })).toBe(true)
    off()
    expect(shown).toEqual([])
  })

  it('returns false and opens the download-locked pop-up for a Free teacher', () => {
    const shown = []
    const off = paywall.subscribe((s) => { if (s) shown.push(s) })
    expect(requireTeacherDownload({ userProfile: {}, tool: 'worksheet' })).toBe(false)
    off()
    expect(shown).toHaveLength(1)
    expect(shown[0].reason).toBe('download-locked')
    expect(shown[0].ctx.tool).toBe('worksheet')
  })
})

describe('requirePaidTeacherAi', () => {
  afterEach(() => paywall.hide())

  it('lets trial, Pro and Max use Zed and opens the ai-locked pop-up for Free', () => {
    expect(requirePaidTeacherAi({ userProfile: { teacherPlan: 'pro' } })).toBe(true)
    const shown = []
    const off = paywall.subscribe((s) => { if (s) shown.push(s) })
    expect(requirePaidTeacherAi({ userProfile: {} })).toBe(false)
    off()
    expect(shown[0].reason).toBe('ai-locked')
  })
  it('on the Free starter opens the paper maker, which is counted, not the uncounted tools', () => {
    const userProfile = { role: 'teacher', teacherPlan: 'trial', teacherTrialKind: 'papers', teacherTrialEndsAt: null }
    expect(requirePaidTeacherAi({ userProfile, allowCredit: true })).toBe(true)
    expect(requirePaidTeacherAi({ userProfile, tool: 'class_list' })).toBe(false)
  })
  it('lets a top-up credit through only where the caller allows it', () => {
    const userProfile = { generationCredits: 1 }
    expect(requirePaidTeacherAi({ userProfile, allowCredit: true })).toBe(true)
    expect(requirePaidTeacherAi({ userProfile })).toBe(false)
    expect(requirePaidTeacherAi({ userProfile: { generationCredits: 0 }, allowCredit: true })).toBe(false)
  })
})
