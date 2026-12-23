import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

/**
 * analytics against the REAL posthog-js. analytics.spec.js uses a fake SDK, and
 * a fake cannot show what reset() does to the SDK's own stored consent and
 * super-properties, which is where two leaks were.
 */

let analytics
let consent
let posthog

beforeEach(async () => {
  localStorage.clear()
  vi.resetModules()
  vi.stubEnv('VITE_POSTHOG_KEY', 'phc_test')
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}')))
  vi.spyOn(console, 'error').mockImplementation(() => {})
  posthog = (await import('posthog-js')).default
  consent = await import('./analyticsConsent.js')
  analytics = await import('./analytics.js')
  consent.setConsent(consent.CONSENT_ACCEPTED)
  analytics.initAnalytics()
  await vi.waitFor(() => expect(posthog.__loaded).toBe(true))
  await vi.waitFor(() => expect(posthog.get_property('$geoip_disable')).toBe(true))
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('analytics on the real SDK', () => {
  it('stops capturing when consent is declined, and starts again when given', async () => {
    expect(posthog.is_capturing()).toBe(true)
    consent.setConsent(consent.CONSENT_DECLINED)
    expect(posthog.is_capturing()).toBe(false)
    consent.setConsent(consent.CONSENT_ACCEPTED)
    await vi.waitFor(() => expect(posthog.is_capturing()).toBe(true))
    expect(posthog.get_property('$geoip_disable')).toBe(true)
  })

  it('keeps IP location off after a sign-out', async () => {
    analytics.identifyUser('uid-teacher', 'teacher')
    await vi.waitFor(() => expect(posthog.get_property('$geoip_disable')).toBe(false))
    analytics.resetAnalytics()
    expect(posthog.get_property('$geoip_disable')).toBe(true)
  })
})
