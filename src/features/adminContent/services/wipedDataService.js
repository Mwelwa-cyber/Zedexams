import { getFunctions, httpsCallable } from 'firebase/functions'
import { doc, getDoc } from 'firebase/firestore'
import app, { db } from '../../../firebase/config'

const check = httpsCallable(getFunctions(app, 'us-central1'), 'adminCheckWipedData', { timeout: 540_000 })

const fix = httpsCallable(getFunctions(app, 'us-central1'), 'adminFixWipedTotals', { timeout: 120_000 })

/** Counts again for the given documents. Returns { fixed, left, failed } as lists of ids. */
export async function fixWipedTotals(kind, ids) {
  return (await fix({ kind, ids })).data
}

/** @param {'quizzes'|'classes'} kind */
export async function checkWipedData(kind) {
  return (await check({ kind })).data
}

// The check names each owner by account number only. This many are looked up;
// the rest still have a link to their page.
const OWNERS_LOOKED_UP = 60

/** Who made or teaches the listed ones: { accountId: 'Name (email)' }. A missing one is left out. */
export async function wipedDataOwners(rows) {
  const ids = [...new Set(rows.map((r) => r.owner).filter(Boolean))].slice(0, OWNERS_LOOKED_UP)
  const found = await Promise.all(ids.map(async (id) => {
    try {
      const u = (await getDoc(doc(db, 'users', id))).data()
      const words = [u?.displayName, u?.email].filter(Boolean)
      return words.length ? [id, words.length === 2 ? `${words[0]} (${words[1]})` : words[0]] : null
    } catch {
      return null
    }
  }))
  return Object.fromEntries(found.filter(Boolean))
}
