import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const { google } = vi.hoisted(() => ({ google: { signInWithGoogle: null } }))
vi.mock('@capacitor/core', () => ({ Capacitor: { Plugins: { FirebaseAuthentication: google } } }))
vi.mock('firebase/auth', () => ({ GoogleAuthProvider: { credential: (id) => ({ id }) } }))
import { getNativeGoogleCredential } from './nativeGoogleCredential'

const good = { credential: { idToken: 'token' } }
const answers = (...list) => {
  google.signInWithGoogle = vi.fn(async () => {
    const next = list.shift()
    if (typeof next === 'string') throw new Error(next)
    return next
  })
}
const failsWith = (code) => expect(getNativeGoogleCredential()).rejects.toMatchObject({ code })
let online
beforeEach(() => { online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true) })
afterEach(() => vi.restoreAllMocks())

it('signs in with the first sheet', async () => {
  answers(good)
  await expect(getNativeGoogleCredential()).resolves.toEqual({ id: 'token' })
  expect(google.signInWithGoogle).toHaveBeenCalledOnce()
})

it('tries the older sheet once when the newer one cannot be used', async () => {
  answers('getCredentialAsync no provider dependencies found', good)
  await expect(getNativeGoogleCredential()).resolves.toEqual({ id: 'token' })
  expect(google.signInWithGoogle.mock.calls).toEqual([[], [{ useCredentialManager: false }]])
})

it.each([
  ['closed by the person', 'activity is cancelled by the user.', 'auth/cancelled-popup-request'],
  ['a build Google does not know', '[28444] Developer console is not set up correctly.', 'auth/google-developer-error'],
  ['no network', 'A network error has occurred', 'auth/google-offline'],
])('does not ask twice: %s', async (_name, message, code) => {
  answers(message)
  await failsWith(code)
  expect(google.signInWithGoogle).toHaveBeenCalledOnce()
})

it.each([
  ['12501: ', 'auth/cancelled-popup-request'],
  ['10: ', 'auth/google-developer-error'],
  ['7: ', 'auth/google-offline'],
  ['No credentials available', 'auth/google-no-account'],
  ['12500: ', 'auth/google-failed'],
])('reads the older sheet’s answer %s', async (message, code) => {
  answers('No credentials available', message)
  await failsWith(code)
})

it('with no internet it says so without opening Google', async () => {
  online.mockReturnValue(false)
  answers(good)
  await failsWith('auth/google-offline')
  expect(google.signInWithGoogle).not.toHaveBeenCalled()
})
