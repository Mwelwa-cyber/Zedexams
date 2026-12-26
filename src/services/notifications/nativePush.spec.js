/**
 * Regression test for native (Android / Capacitor) push registration.
 *
 * The bug: on the Android build, push notifications never arrived because there
 * was no native FCM integration at all — isPushSupported() returned false on
 * native, so no token was ever minted or written to users/{uid}.fcmTokens, and
 * the server-side sender had nowhere to deliver. This module drives the
 * @capacitor-firebase/messaging plugin to request permission, fetch the native
 * token, and persist it into the SAME fcmTokens array the web path uses.
 *
 * These tests assert the token actually lands in Firestore on grant, stays out
 * on denial, and that the permission is the phone's own answer.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'

const h = vi.hoisted(() => ({
  updateDocMock: vi.fn(async () => {}),
  captureMock: vi.fn(),
  state: { plugin: null, phone: null },
}))

vi.mock('../../utils/runtime', () => ({
  isNativePlatform: () => true,
  nativePlugin: (name) => ({ FirebaseMessaging: h.state.plugin, ZedStudyReminders: h.state.phone })[name] || null,
}))
vi.mock('../../utils/analytics', () => ({ capture: (...args) => h.captureMock(...args) }))
vi.mock('firebase/firestore', () => ({
  doc: (...args) => ({ __doc: args }),
  arrayUnion: (value) => ({ __arrayUnion: value }),
  arrayRemove: (value) => ({ __arrayRemove: value }),
  serverTimestamp: () => ({ __ts: true }),
  updateDoc: (...args) => h.updateDocMock(...args),
}))
vi.mock('../../firebase/config', () => ({ db: { __db: true } }))

function makePlugin({
  receiveOnRequest = 'granted',
  receiveOnCheck = 'granted',
  token = 'native-token-123',
} = {}) {
  return {
    requestPermissions: vi.fn(async () => ({ receive: receiveOnRequest })),
    checkPermissions: vi.fn(async () => ({ receive: receiveOnCheck })),
    getToken: vi.fn(async () => ({ token })),
    deleteToken: vi.fn(async () => {}),
    addListener: vi.fn(async () => ({ remove() {} })),
  }
}

// Fresh module per test so the module-level permission cache / listener guard
// reset — mirrors how the app loads it once per process.
async function load() {
  vi.resetModules()
  return import('./nativePush')
}

describe('nativePush', () => {
  beforeEach(() => {
    h.updateDocMock.mockClear()
    h.captureMock.mockClear()
    h.state.plugin = null
    h.state.phone = null
    localStorage.clear()
  })

  it('registers the native FCM token into fcmTokens on grant', async () => {
    h.state.plugin = makePlugin({ receiveOnRequest: 'granted', token: 'tok-A' })
    const { requestNativePushPermission } = await load()

    const result = await requestNativePushPermission('user1')

    expect(result).toBe('granted')
    expect(h.updateDocMock).toHaveBeenCalledTimes(1)
    const [, data] = h.updateDocMock.mock.calls[0]
    expect(data.fcmTokens).toEqual({ __arrayUnion: 'tok-A' })
    expect(h.captureMock).toHaveBeenCalledWith('push_token_registered', { platform: 'native' })
  })

  it('does NOT register a token when permission is denied', async () => {
    h.state.plugin = makePlugin({ receiveOnRequest: 'denied' })
    const { requestNativePushPermission } = await load()

    const result = await requestNativePushPermission('user1')

    expect(result).toBe('denied')
    expect(h.updateDocMock).not.toHaveBeenCalled()
    expect(h.captureMock).toHaveBeenCalledWith('push_permission_denied', { platform: 'native' })
  })

  it('silently re-registers on sign-in when already granted', async () => {
    h.state.plugin = makePlugin({ receiveOnCheck: 'granted', token: 'tok-refresh' })
    const { refreshNativeTokenIfGranted } = await load()

    const out = await refreshNativeTokenIfGranted('user2')

    expect(out).toBe('tok-refresh')
    expect(h.updateDocMock).toHaveBeenCalledTimes(1)
  })

  it('refresh is a no-op (never prompts) when permission not yet granted', async () => {
    h.state.plugin = makePlugin({ receiveOnCheck: 'prompt' })
    const { refreshNativeTokenIfGranted } = await load()

    const out = await refreshNativeTokenIfGranted('user2')

    expect(out).toBe(null)
    expect(h.updateDocMock).not.toHaveBeenCalled()
  })

  it('reports unsupported when the messaging plugin is not registered', async () => {
    h.state.plugin = null
    const { isNativePushSupported, nativePushPermission } = await load()

    expect(isNativePushSupported()).toBe(false)
    expect(await nativePushPermission()).toBe('unsupported')
  })

  it('does not re-attribute a rotated token after sign-out (shared device)', async () => {
    const plugin = makePlugin({ receiveOnRequest: 'granted', token: 'tok-initial' })
    h.state.plugin = plugin
    const mod = await load()

    // User A grants + registers; this binds the tokenReceived listener.
    await mod.requestNativePushPermission('userA')
    expect(h.updateDocMock).toHaveBeenCalledTimes(1)
    // Capture the rotation callback the module registered.
    const onTokenReceived = plugin.addListener.mock.calls.find((c) => c[0] === 'tokenReceived')[1]

    // User A signs out.
    mod.clearNativePushUser()

    // FCM rotates the token while nobody is signed in — must NOT persist to A.
    onTokenReceived({ token: 'tok-rotated-while-signed-out' })
    expect(h.updateDocMock).toHaveBeenCalledTimes(1) // still just the initial grant
  })

  it('sign-out takes the token off the profile and deletes it from the phone', async () => {
    const plugin = makePlugin({ token: 'tok-A' })
    h.state.plugin = plugin
    const mod = await load()
    await mod.requestNativePushPermission('userA')
    h.updateDocMock.mockClear()

    await mod.releaseNativePushToken('userA')

    expect(h.updateDocMock.mock.calls[0][1]).toEqual({ fcmTokens: { __arrayRemove: 'tok-A' } })
    expect(plugin.deleteToken).toHaveBeenCalledTimes(1)
  })

  it('gives the permission as the phone has it now, not as it was at sign-in', async () => {
    h.state.plugin = makePlugin({ receiveOnCheck: 'prompt' })
    const mod = await load()
    expect(await mod.nativePushPermission()).toBe('default')
    h.state.plugin.checkPermissions.mockResolvedValue({ receive: 'granted' })
    expect(await mod.nativePushPermission()).toBe('granted')
  })

  it('Android 12 and older: notifications turned off in the phone settings read as denied', async () => {
    h.state.plugin = makePlugin() // the push plugin says 'granted' whatever the setting is
    h.state.phone = { getStatus: async () => ({ notifications: 'denied' }) }
    const mod = await load()
    expect(await mod.nativePushPermission()).toBe('denied')
    expect(await mod.requestNativePushPermission('user1')).toBe('denied')
    expect(await mod.refreshNativeTokenIfGranted('user1')).toBe(null)
    expect(h.updateDocMock).not.toHaveBeenCalled()
  })

  it('says "error" when allowed but the phone gives no token', async () => {
    h.state.plugin = makePlugin({ token: '' })
    const mod = await load()
    expect(await mod.requestNativePushPermission('user1')).toBe('error')
  })

  // Android's deleteToken answers before the token is gone, and says nothing
  // when it fails with no internet.
  it('never files the last child’s token under the next one', async () => {
    vi.useFakeTimers()
    try {
      const plugin = makePlugin({ token: 'tok-A' })
      h.state.plugin = plugin
      const mod = await load()
      await mod.requestNativePushPermission('userA')
      // Signs out with no internet: the profile update never comes back.
      h.updateDocMock.mockImplementationOnce(() => new Promise(() => {}))
      const out = mod.releaseNativePushToken('userA')
      await vi.advanceTimersByTimeAsync(3000)
      await out
      h.updateDocMock.mockClear()

      plugin.getToken.mockResolvedValueOnce({ token: 'tok-A' }).mockResolvedValue({ token: 'tok-B' })
      const next = mod.refreshNativeTokenIfGranted('userB')
      await vi.advanceTimersByTimeAsync(3000)
      expect(await next).toBe('tok-B')
      expect(h.updateDocMock.mock.calls.map((c) => c[1].fcmTokens)).toEqual([{ __arrayUnion: 'tok-B' }])
      expect(JSON.parse(localStorage.getItem('zedexams:push-token'))).toEqual({ uid: 'userB', token: 'tok-B' })
    } finally { vi.useRealTimers() }
  })

  it('forgets the token once the profile no longer holds it', async () => {
    h.state.plugin = makePlugin({ token: 'tok-A' })
    const mod = await load()
    await mod.requestNativePushPermission('userA')
    await mod.releaseNativePushToken('userA')
    expect(localStorage.getItem('zedexams:push-token')).toBeNull()
  })
})
