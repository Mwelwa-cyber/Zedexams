// Take the authenticator app off another admin's account, so an admin who lost
// their phone can set up a new one. The callable (functions/security/
// resetAdminMfa.js) allows super admins only, with a recent sign-in, and writes
// the security log; nothing is decided here.
import { getFunctions, httpsCallable } from 'firebase/functions'
import app from '../../../firebase/config'
import { regionFor } from '../../../config/functionRegions'

export function resetTwoStepSignIn({ uid, reason }) {
  return httpsCallable(getFunctions(app, regionFor('resetAdminMfa')), 'resetAdminMfa')({ uid, reason })
}
