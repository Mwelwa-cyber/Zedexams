/**
 * What `import … from 'firebase/functions'` gives the app
 * (scripts/lib/plainCallableErrors.mjs sends the import here).
 *
 * SDK 12.19 writes the HTTP number after every message a function sends:
 * "Pick a class first. [400]". Many screens show that sentence as it is, so the
 * number is taken off here, once, for all of them. Everything else about the
 * error — code, details — is the SDK's own.
 */
import { httpsCallable as sdkCallable } from 'firebase/functions'
import { withoutStatus } from '../shared/utils/serverMessage.js'

export * from 'firebase/functions'

export function httpsCallable(...args) {
  const call = sdkCallable(...args)
  const plain = (data, options) => call(data, options).catch((err) => {
    if (typeof err?.message === 'string') err.message = withoutStatus(err.message)
    throw err
  })
  return Object.assign(plain, { stream: call.stream })
}
