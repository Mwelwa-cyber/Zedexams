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
  let result
  try {
    result = await FirebaseAuthentication.signInWithGoogle()
  } catch (err) {
    // Normalise a user-cancelled native sheet (Google code 12501 / "canceled"
    // message) to the same code the popup flow uses, so Login/Register treat
    // it as a silent no-op rather than a "sign-in failed" error.
    const msg = String(err?.message || err || '')
    if (err?.code === '12501' || /cancel/i.test(msg)) {
      const cancelled = new Error('Google sign-in was cancelled.')
      cancelled.code = 'auth/cancelled-popup-request'
      throw cancelled
    }
    // Google Play Services code 10 (DEVELOPER_ERROR) / "developer error" means
    // the signing key's SHA-1/SHA-256 fingerprint isn't registered against the
    // Android OAuth client in Firebase, or google-services.json is stale.
    // Give it a dedicated code so the UI shows an actionable message instead of
    // a raw native string.
    if (err?.code === '10' || /developer error/i.test(msg)) {
      const devErr = new Error('Google sign-in is misconfigured for this build.')
      devErr.code = 'auth/google-developer-error'
      throw devErr
    }
    throw err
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
