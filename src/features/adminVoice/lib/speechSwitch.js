/**
 * The admin switch for Google Cloud TTS on learner screens.
 *
 * Stored at settings/speech (admin-only by the settings rule). /api/tts reads
 * it (functions/speechSwitchCore.js): when `googleForLearners` is false, only
 * admins are served and everyone else hears a recording or the phone's own
 * voice. A missing doc means ON, which is how the site worked before.
 */

import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { auth, db } from '../../../firebase/config'

const SWITCH_REF = () => doc(db, 'settings', 'speech')

/** True unless an admin has switched Google off for learners. */
export function googleOnForLearners(data) {
  return !(data && data.googleForLearners === false)
}

export async function fetchSpeechSwitch() {
  const snap = await getDoc(SWITCH_REF())
  return googleOnForLearners(snap.exists() ? snap.data() : null)
}

export async function saveSpeechSwitch(on) {
  await setDoc(SWITCH_REF(), {
    googleForLearners: Boolean(on),
    updatedAt: serverTimestamp(),
    updatedBy: auth?.currentUser?.uid || null,
  }, { merge: true })
}
