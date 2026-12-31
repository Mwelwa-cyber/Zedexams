import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({ options: {}, call: vi.fn() }))
vi.mock('../firebase/config', () => ({ default: {} }))
vi.mock('firebase/functions', () => ({
  getFunctions: () => ({}),
  httpsCallable: (_functions, name, options) => {
    h.options[name] = options
    return (payload) => h.call(name, payload)
  },
}))

import { explainQuizAnswer, structureImportedQuiz, structureScannedQuiz } from './aiAssistant.js'

const fail = (message, details, code = 'functions/resource-exhausted') =>
  h.call.mockRejectedValueOnce(Object.assign(new Error(message), { code, details }))

beforeEach(() => { h.call.mockReset() })

describe('aiAssistant', () => {
  it('gives the SDK a longer limit than the server wherever the server is allowed over 70s', () => {
    // timeoutSeconds in functions/index.js
    const server = {
      structureImportedQuiz: 360, structureScannedQuiz: 300, structureImportedNote: 120,
      ocrNotePages: 240, suggestQuizAnswers: 120,
    }
    for (const [name, seconds] of Object.entries(server)) {
      expect(h.options[name]?.timeout, name).toBeGreaterThan(seconds * 1000)
    }
  })

  it('says tomorrow only for the daily limit', async () => {
    fail('Daily AI limit reached. Please try again tomorrow.', { reason: 'daily_quota_exhausted' })
    await expect(explainQuizAnswer({})).rejects.toThrow(/tomorrow/)

    fail('AI is busy right now. Please wait a moment and try again.')
    await expect(explainQuizAnswer({})).rejects.toThrow('AI is busy right now. Please wait a moment and try again.')

    fail('Too many requests.', { reason: 'burst_rate_limit', retryAfterSec: 35 })
    await expect(explainQuizAnswer({})).rejects.toThrow(/35 seconds/)

    fail('Paused.', { reason: 'monthly_budget_exhausted' })
    await expect(explainQuizAnswer({})).rejects.toThrow(/The AI is resting until/)

    fail('resource-exhausted')
    await expect(explainQuizAnswer({})).rejects.toThrow('Too many requests in a short time. Please try again shortly.')
  })

  it('keeps the code and details the importers decide a retry on', async () => {
    fail('Limit', { reason: 'daily_quota_exhausted' })
    await expect(structureScannedQuiz({})).rejects.toMatchObject({
      code: 'functions/resource-exhausted', details: { reason: 'daily_quota_exhausted' },
    })
    fail('Limit', { reason: 'daily_quota_exhausted' })
    await expect(structureImportedQuiz({})).rejects.toMatchObject({ code: 'functions/resource-exhausted' })
  })
})
