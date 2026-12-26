import { GoogleAuthProvider } from 'firebase/auth'

// Native Google sign-in via @capacitor-firebase/authentication. The plugin is
// looked up through Capacitor's runtime registry rather than a static
// `import('@capacitor-firebase/authentication')` so the web build never has to
// resolve the native specifier — the same package-agnostic pattern App Check
// uses in firebase/config.js. The plugin is configured with
// `skipNativeAuth: true` (capacitor.config.json), so it performs only the
// OAuth handshake and returns a credential; we complete sign-in on the JS SDK
// with signInWithCredential so the app's auth state matches the web flow.
//
// Shared by sign-in (AuthContext) and by the re-authentication step before an
// account is deleted (accountService), where a popup cannot work either.
const CANCELLED = 'auth/cancelled-popup-request'
const DEVELOPER = 'auth/google-developer-error'
const OFFLINE = 'auth/google-offline'
// These mean the same whichever sheet Google shows, so there is no second try.
const SURE = [CANCELLED, DEVELOPER, OFFLINE]

/**
 * What went wrong, from the words alone: for these errors the plugin sends no
 * code (FirebaseAuthenticationHelper.createErrorCode). The older sheet writes
 * the Play Services number in front ("12501: ", "7: "). Words for each code are
 * in friendlyErrors.js.
 */
function googleErrorCode(err) {
  const msg = String(err?.message || err || '')
  const number = err?.code || /^\s*(\d+):/.exec(msg)?.[1]
  // Closed by the person: they know, so Login and Register say nothing.
  if (number === '12501' || /cancel/i.test(msg)) return CANCELLED
  // The signing key's fingerprint is not registered against the Android OAuth
  // client in Firebase, or google-services.json is stale.
  if (number === '10' || /developer (error|console)/i.test(msg)) return DEVELOPER
  if (number === '7' || /network|timed? ?out/i.test(msg)) return OFFLINE
  if (number === '4' || /no credentials? available|no provider|cannot find a matching credential/i.test(msg)) return 'auth/google-no-account'
  return 'auth/google-failed'
}

function coded(code, message) {
  const err = new Error(message)
  err.code = code
  return err
}
const readable = (err) => coded(googleErrorCode(err), String(err?.message || err || 'Google sign-in failed.'))

export async function getNativeGoogleCredential() {
  const { Capacitor } = await import('@capacitor/core').catch(() => ({}))
  const FirebaseAuthentication = Capacitor?.Plugins?.FirebaseAuthentication || null
  if (!FirebaseAuthentication) {
    // Plugin not registered — the native build is missing
    // @capacitor-firebase/authentication or hasn't been `cap sync`-ed.
    const err = new Error('Google sign-in is not available in this app build.')
    err.code = 'auth/operation-not-supported-in-this-environment'
    throw err
  }
  // Ask before Google does: with no internet its own answer names no reason.
  if (navigator.onLine === false) throw coded(OFFLINE, 'No internet.')
  let result
  try {
    result = await FirebaseAuthentication.signInWithGoogle()
  } catch (first) {
    if (SURE.includes(googleErrorCode(first))) throw readable(first)
    // The plugin's default is Android's newer account sheet, which some phones
    // do not have or cannot open. The older Google sheet is still in it.
    try {
      result = await FirebaseAuthentication.signInWithGoogle({ useCredentialManager: false })
    } catch (second) {
      throw readable(second)
    }
  }
  const idToken = result?.credential?.idToken
  if (!idToken) {
    // The native sheet completed but no Firebase ID token came back. On Android
    // the plugin can only mint an ID token when the Web OAuth client ID is
    // configured — `serverClientId` in capacitor.config.json, backed by a
    // type-3 ("web") OAuth client in google-services.json. Without it
    // signInWithGoogle returns an access token but no idToken, so
    // signInWithCredential below would fail anyway.
    //
    // Use a DEDICATED code, not auth/invalid-credential: the email/password
    // path maps auth/invalid-credential to "Wrong email or password", which
    // would mislead the user on a Google sign-in failure.
    const err = new Error('Google sign-in could not be completed on this device.')
    err.code = 'auth/google-no-id-token'
    throw err
  }
  return GoogleAuthProvider.credential(idToken, result?.credential?.accessToken)
}
