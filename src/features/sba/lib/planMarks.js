/**
 * The marks a teacher sets for each task of a secondary SBA plan, kept on this
 * device. They are a plan for the year, not part of one task: losing them on a
 * refresh, or on a look at another Form, meant typing them all again.
 *
 * Shape: { 'english:F2': { 'F2-1': 20, … }, … }, one entry per subject and Form.
 */

const storeKey = (uid) => `zedexams:sba-secondary-marks:${uid}`

export const planKey = (subject, form) => `${subject}:${form}`

const isMarks = (n) => Number.isInteger(n) && n >= 0 && n <= 100

export function readPlanMarks(uid, storage) {
  try {
    const raw = (uid && JSON.parse(storage?.getItem(storeKey(uid)))) || {}
    const out = {}
    for (const [plan, marks] of Object.entries(raw)) {
      const kept = Object.entries(marks || {}).filter(([, n]) => isMarks(n))
      if (kept.length) out[plan] = Object.fromEntries(kept)
    }
    return out
  } catch { return {} }
}

export function rememberPlanMarks(uid, marks, storage) {
  if (!uid) return
  try { storage?.setItem(storeKey(uid), JSON.stringify(marks)) } catch { /* private or full storage */ }
}
