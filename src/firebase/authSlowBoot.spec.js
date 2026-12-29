/**
 * How long a signed-in person waits for the app to know who they are, on a
 * connection where every answer is slow. The real Firebase Auth SDK, with only
 * the network and the storage replaced.
 *
 * The first case is the start-up as it was. It is kept so the second one is a
 * comparison, and so an SDK that stops waiting for these things says so here.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

// The SDK's node build keeps the fetch it finds when it loads, so give it one
// that always asks the current stand-in.
const net = vi.hoisted(() => {
  const holder = { fetch: null }
  globalThis.fetch = (...args) => holder.fetch(...args)
  return holder
})

import { deleteApp, initializeApp } from 'firebase/app'
import { initializeAuth, multiFactor, onAuthStateChanged } from 'firebase/auth'
import { deferPopupHelper } from './authPopupHelper'
import {
  __resetAuthSessionGuardForTests,
  disarmAuthSessionGuard,
  installAuthSessionGuard,
  limitAttestationWait,
} from './authSessionGuard'

const SLOW_MS = 400
const LIMIT_MS = 300
const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) })
const json = (status, body) => new Response(JSON.stringify(body), { status })

const saved = {
  uid: 'learner-1',
  email: 'learner@example.com',
  emailVerified: true,
  isAnonymous: false,
  providerData: [],
  // Older than an hour, like most opens.
  stsTokenManager: { refreshToken: 'refresh', accessToken: 'old', expirationTime: Date.now() - 1000 },
  createdAt: '1', lastLoginAt: '1',
}

let app
let disk
let asked

function open({ fast, lookup = () => json(200, { users: [{ localId: 'learner-1', email: saved.email, emailVerified: true }] }) }) {
  class Disk {
    static type = 'LOCAL'
    type = 'LOCAL'
    async _isAvailable() { return true }
    async _get(key) { return disk.get(key) ?? null }
    async _set(key, value) { disk.set(key, value) }
    async _remove(key) { disk.delete(key) }
    _addListener() {}
    _removeListener() {}
  }
  class PopupHelper {
    // Signing out clears a redirect sign-in too, through this storage.
    _redirectPersistence = Disk
    async _completeRedirectFn() { return null }
    get _shouldInitProactively() { return true }
    async _initialize() { asked.push('pop-up helper'); await wait(SLOW_MS) }
  }
  net.fetch = async (url) => {
    const refresh = String(url).includes('securetoken')
    asked.push(refresh ? 'new token' : 'account')
    await wait(SLOW_MS)
    return refresh
      ? json(200, { access_token: 'new', refresh_token: 'refresh', expires_in: '3600' })
      : lookup()
  }

  disk.set('firebase:authUser:key:slow-boot', saved)
  app = initializeApp({ apiKey: 'key', projectId: 'p', appId: 'a' }, 'slow-boot')
  installAuthSessionGuard({ persistences: [Disk], fetchTarget: net, limitMs: fast ? LIMIT_MS : 0 })
  const began = Date.now()
  const auth = initializeAuth(app, { persistence: [Disk], popupRedirectResolver: PopupHelper })
  auth._getAppCheckToken = async () => { asked.push('device check'); await wait(SLOW_MS); return 'attested' }
  if (fast) {
    limitAttestationWait(auth)
    deferPopupHelper(auth)
  }
  return new Promise((resolve) => {
    onAuthStateChanged(auth, (user) => resolve({
      user, auth, ms: Date.now() - began, ...disarmAuthSessionGuard(),
    }))
  })
}

beforeEach(() => {
  __resetAuthSessionGuardForTests()
  localStorage.setItem('auth:hasSession', '1')
  disk = new Map()
  asked = []
})
afterEach(async () => {
  if (app) await deleteApp(app)
  app = null
  localStorage.clear()
})

describe('opening the app on a slow connection, signed in', () => {
  it('used to wait for five slow answers, one after another', async () => {
    const { user, ms } = await open({ fast: false })
    expect(user.uid).toBe('learner-1')
    expect(asked).toEqual(['pop-up helper', 'device check', 'new token', 'device check', 'account'])
    expect(ms).toBeGreaterThanOrEqual(5 * SLOW_MS - 50)
  }, 15_000)

  it('now opens as the saved person once the limit passes', async () => {
    const { user, ms, unverified } = await open({ fast: true })
    expect(user.uid).toBe('learner-1')
    expect(unverified).toBe(true)
    expect(asked).not.toContain('pop-up helper')
    expect(ms).toBeLessThan(2 * SLOW_MS)
    expect(disk.get('firebase:authUser:key:slow-boot').uid).toBe('learner-1')
  }, 15_000)

  it('and finishes the check afterwards', async () => {
    const { user } = await open({ fast: true })
    await user.reload()
    expect(asked.at(-1)).toBe('account')
    expect(await user.getIdToken()).toBe('new')
  }, 15_000)

  // Why the admin guard waits (`mfaUnknown` in AuthContext).
  it('does not know about two-step sign-in until the check has finished', async () => {
    const { user } = await open({
      fast: true,
      lookup: () => json(200, { users: [{
        localId: 'learner-1', email: saved.email, emailVerified: true,
        mfaInfo: [{ mfaEnrollmentId: 'totp-1', enrolledAt: '2026-08-01T00:00:00Z', totpInfo: {} }],
      }] }),
    })
    expect(multiFactor(user).enrolledFactors).toHaveLength(0)
    await user.reload()
    expect(multiFactor(user).enrolledFactors).toHaveLength(1)
  }, 15_000)

  it('signs out an account that was disabled, as soon as that answer comes', async () => {
    const { user, auth } = await open({
      fast: true,
      lookup: () => json(400, { error: { message: 'USER_DISABLED' } }),
    })
    await expect(user.reload()).rejects.toMatchObject({ code: 'auth/user-disabled' })
    expect(auth.currentUser).toBe(null)
    expect(disk.has('firebase:authUser:key:slow-boot')).toBe(false)
  }, 15_000)
})

describe('the parts of the SDK this relies on', () => {
  it('are still there under the same names', () => {
    // A rename would leave the app working and slow again, with nothing failing.
    const dir = path.resolve('node_modules/@firebase/auth/dist/esm')
    const source = readdirSync(dir).filter((f) => f.endsWith('.js'))
      .map((f) => readFileSync(path.join(dir, f), 'utf8')).join('\n')
    expect(source).toContain('_popupRedirectResolver?._shouldInitProactively')
    expect(source).toContain('get _shouldInitProactively()')
    expect(source).toMatch(/await (this|auth)\._getAppCheckToken\(\)/)
  })
})
