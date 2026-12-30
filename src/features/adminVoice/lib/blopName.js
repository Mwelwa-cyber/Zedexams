/**
 * The admin switch for Blop saying a learner's first name.
 *
 * `settings/blopName.enabled` is read by getBlopHello (functions/blopName). A
 * missing doc means OFF: turning it on sends children's first names to
 * ElevenLabs. What has been recorded is counted by the server in
 * `settings/blopNameCounts`. Both docs are admin-only by the settings rule.
 */
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore'
import { getFunctions, httpsCallable } from 'firebase/functions'
import app, { auth, db } from '../../../firebase/config'

/** The server's own limits (blopNameCore.js LIMITS); test:blop-welcome fails if they differ. */
export const NAME_LIMITS = Object.freeze({ namesPerDay: 40, namesPerMonth: 400, creditsPerMonth: 5000 })

/** The counts as they stand today: yesterday's and last month's do not count. */
export function countsNow(data, now = new Date()) {
  const day = now.toISOString().slice(0, 10)
  const today = data?.day === day ? data : null
  const month = data?.month === day.slice(0, 7) ? data : null
  return {
    today: today?.dayNames ?? 0,
    month: month?.monthNames ?? 0,
    monthCredits: month?.monthCredits ?? 0,
    total: data?.totalNames ?? 0,
    totalCredits: data?.totalCredits ?? 0,
  }
}

export async function fetchBlopNames() {
  const [flag, counts] = await Promise.all([getDoc(doc(db, 'settings', 'blopName')), getDoc(doc(db, 'settings', 'blopNameCounts'))])
  return { on: flag.exists() && flag.data()?.enabled === true, counts: countsNow(counts.exists() ? counts.data() : null) }
}

export async function saveBlopNames(on) {
  await setDoc(doc(db, 'settings', 'blopName'), {
    enabled: Boolean(on), updatedAt: serverTimestamp(), updatedBy: auth?.currentUser?.uid || null,
  }, { merge: true })
}

/** One name an admin types, recorded the way a learner's would be. Works with the switch off. */
export async function tryBlopName(name) {
  const { data } = await httpsCallable(getFunctions(app, 'us-central1'), 'getBlopHello')({ tryName: name })
  if (data?.status !== 'ready') throw new Error(data?.reason || 'No recording came back.')
  return URL.createObjectURL(new Blob([Uint8Array.from(atob(data.audioBase64), (c) => c.charCodeAt(0))], { type: 'audio/mpeg' }))
}
